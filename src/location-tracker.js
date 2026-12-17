/* One GPS watch and one compass listener, independent of the map renderer. */
(function(root){
    'use strict';
    const Navigation=typeof module==='object'&&module.exports?require('./walk-navigation.js'):root.WalkNavigation;
    class LocationTracker {
        constructor(options={}){
            this.options={highAccuracy:true,timeout:15000,maximumAge:5000,minAngleChange:3,...options};
            this.tracking=false;this.watchId=null;this.userLocation=null;this.heading=null;this._headingAt=0;this._boundOrientation=null;
            this._generation=0;this._lastFix=null;this._expiry=null;this._orientationPermission=null;
            this._button=typeof options.button==='string'?document.querySelector(options.button):options.button;
            this._button?.addEventListener('click',event=>{
                event.preventDefault();event.stopPropagation();
                if(this.options.onLocate?.())return;
                this.options.onUserToggle?.(!this.tracking);
                this.toggle();
            });
        }
        start({requestOrientation=true}={}){this._startTracking(requestOrientation);return this;}
        stop(){this._stopTracking();return this;}
        suspend(){this._stopTracking(false);}
        resume(){this._startTracking(false);}
        toggle(){return this.tracking?this.stop():this.start();}
        isTracking(){return this.tracking;}
        getLocation(){return this.userLocation;}
        getHeading(){return this.tracking&&Date.now()-this._headingAt<10000?this.heading:null;}
        _startTracking(requestOrientation=true){
            if(this.tracking){
                if(requestOrientation)this._startOrientationWatch(true);
                return;
            }
            if(!navigator.geolocation){this.options.onLocationError?.({type:'unsupported'});return;}
            const generation=++this._generation;
            this.tracking=true;this._updateButtonState('locating');this._startOrientationWatch(requestOrientation);
            try{
                this.watchId=navigator.geolocation.watchPosition(
                    position=>{if(generation===this._generation)this._onLocationFound(position);},
                    error=>{if(generation===this._generation)this._onLocationError(error);},
                    {enableHighAccuracy:this.options.highAccuracy,timeout:this.options.timeout,maximumAge:this.options.maximumAge}
                );
            }catch{this._onLocationError({code:1});}
        }
        _stopTracking(notify=true){
            const wasTracking=this.tracking||this.watchId!==null;
            this.tracking=false;this._generation++;
            clearTimeout(this._expiry);this._lastFix=null;
            if(this.watchId!==null){navigator.geolocation.clearWatch(this.watchId);this.watchId=null;}
            this._stopOrientationWatch();this.userLocation=null;this.heading=null;this._headingAt=0;
            this._updateButtonState('off');this.options.onRender?.(null,null);
            if(wasTracking&&notify)this.options.onLocationError?.({type:'stopped'});
        }
        _onLocationFound(position){
            if(!this.tracking)return;
            const coords=position?.coords;
            if(!coords)return;
            const location={lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,speed:coords.speed,heading:this.getHeading(),timestamp:position.timestamp};
            if(!Navigation.validFix(location,this._lastFix))return;
            if(this.userLocation&&location.timestamp-this.userLocation.timestamp<(this.options.minFixInterval||0)&&
                Navigation.reliable(location)===Navigation.reliable(this.userLocation))return;
            this._lastFix=location;
            const center=this.options.geofenceCenter;
            if(center&&this.options.geofenceRadius){
                const distance=this._getDistance(location.lat,location.lng,center[0],center[1]);
                if(distance-location.accuracy>this.options.geofenceRadius){
                    this._clearLocation();this.options.onGeofenceViolation?.({distance,limit:this.options.geofenceRadius,location});return;
                }
            }
            this.userLocation=location;this._updateButtonState('active');this.options.onRender?.(location,this.getHeading());this.options.onLocationFound?.(location);
            clearTimeout(this._expiry);
            this._expiry=setTimeout(()=>{
                if(this.userLocation!==location)return;
                this._clearLocation();this.options.onLocationError?.({type:'stale'});
            },Math.max(1,location.timestamp+Navigation.maxFixAge-Date.now()));
            this._expiry.unref?.();
        }
        _clearLocation(){
            clearTimeout(this._expiry);this.userLocation=null;this._updateButtonState('locating');this.options.onRender?.(null,null);
        }
        _onLocationError(error){
            if(!this.tracking)return;
            if(error.code===1)this._stopTracking(false);
            else this._clearLocation();
            this.options.onLocationError?.(error);
        }
        _startOrientationWatch(requestPermission){
            if(this._boundOrientation)return;
            this._boundOrientation=event=>this._onOrientation(event);
            const listener=this._boundOrientation;
            const OrientationEvent=window.DeviceOrientationEvent;
            if(OrientationEvent&&typeof OrientationEvent.requestPermission==='function'){
                if(this._orientationPermission==='granted'){window.addEventListener('deviceorientation',listener,true);return;}
                if(!requestPermission){this._boundOrientation=null;return;}
                OrientationEvent.requestPermission().then(state=>{
                    this._orientationPermission=state;
                    if(this._boundOrientation!==listener)return;
                    if(state==='granted'&&this.tracking&&this._boundOrientation)window.addEventListener('deviceorientation',this._boundOrientation,true);
                    else this._boundOrientation=null;
                }).catch(()=>{if(this._boundOrientation===listener)this._boundOrientation=null;});
            }else window.addEventListener('ondeviceorientationabsolute' in window?'deviceorientationabsolute':'deviceorientation',this._boundOrientation,true);
        }
        _stopOrientationWatch(){
            if(!this._boundOrientation)return;
            window.removeEventListener('deviceorientationabsolute',this._boundOrientation,true);window.removeEventListener('deviceorientation',this._boundOrientation,true);this._boundOrientation=null;
        }
        _onOrientation(event){
            if(!this.tracking)return;
            let heading=null;
            if(Number.isFinite(event.webkitCompassHeading)&&(!Number.isFinite(event.webkitCompassAccuracy)||(event.webkitCompassAccuracy>=0&&event.webkitCompassAccuracy<=30)))heading=event.webkitCompassHeading;
            else if((event.absolute===true||event.type==='deviceorientationabsolute')&&Number.isFinite(event.alpha))heading=360-event.alpha;
            heading=this._normalizeHeading(heading);if(heading===null)return;
            if(Number.isFinite(screen.orientation?.angle))heading=this._normalizeHeading(heading+screen.orientation.angle);
            this._headingAt=Date.now();
            if(this.heading!==null&&Math.abs(((heading-this.heading+540)%360)-180)<this.options.minAngleChange)return;
            this.heading=heading;
            if(this.userLocation){this.userLocation.heading=heading;this.options.onRender?.(this.userLocation,heading);}
            this.options.onHeadingChanged?.(heading);
        }
        _normalizeHeading(value){if(value===null||value===undefined||!Number.isFinite(Number(value)))return null;return ((Number(value)%360)+360)%360;}
        _updateButtonState(state){
            if(!this._button)return;
            this._button.classList.remove('locating','gps-active');
            if(state==='locating')this._button.classList.add('locating');
            if(state==='active')this._button.classList.add('gps-active');
            this._button.setAttribute('aria-pressed',String(this.tracking));
            this._button.setAttribute('aria-label',this.tracking?'Stop location tracking':'Track my location');
        }
        _getDistance(lat1,lng1,lat2,lng2){
            const r=Math.PI/180,p1=lat1*r,p2=lat2*r,dp=(lat2-lat1)*r,dl=(lng2-lng1)*r;
            const a=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
            return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
        }
    }
    if(typeof module==='object'&&module.exports)module.exports=LocationTracker;else root.LocationTracker=LocationTracker;
})(typeof globalThis!=='undefined'?globalThis:this);
