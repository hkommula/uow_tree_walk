# GitHub Pages deployment

In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. The workflow publishes on pushes to `main` and can also be run from Actions. It validates the source, packages a static Pages artifact and publishes it as one deployment. [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)

Set the version and default update policy in [app-release.json](app-release.json). The workflow generates `version.json` with the full commit SHA, UTC packaging time and policy. Deploying the same commit again keeps its build ID; a new commit gets a new one.

| Release | Version | Policy |
| --- | --- | --- |
| Fix | Increase the patch number | `silent`, reload once at a safe point |
| Feature | Increase the minor number | `optional`, wait for the visitor to accept |
| Major | Increase the major number | `mandatory`, update at the next safe point |

The app also derives the minimum policy from the version change, so a visitor who skips releases still receives the appropriate prompt. An active walk can continue until paused or finished. The app saves progress before restarting and uses the existing stable tree IDs and storage keys. If storage or the deployment is unavailable, the current page can continue.

The worker tries the network first for page navigations and falls back to its verified offline shell. Each new shell is verified before activation. Old tabs keep their own resources until they close or restart. Public basemap and tile requests follow their providers' normal cache headers. The previous cache-first service worker can pick up the first Actions build after all legacy Tree Walk tabs or installed windows close and reopen.

## Local checks

Run the source directly with `py tools/preview.py`. To inspect a production artifact, pass the full commit SHA to `node tools/build-pages.mjs <new-directory> <commit-sha>` and serve that directory over HTTP. The builder needs only Node.js and does not modify the source tree.

Run `node --test tests/*.test.cjs` for source and packaging tests. With isolated Chromium listening on port 9222, run `node tools/update-qa.mjs` to exercise the real worker and app across several local deployments. The legacy fixture is read from commit `e94a14a`; pass an alternate legacy Git ref as the first argument when needed.
