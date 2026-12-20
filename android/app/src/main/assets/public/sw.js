/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "2f0ef973338d7ee4d6e19c4df00965df"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9aa115197da784447bba40f2e02124f8"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9a87059a0766efbb81e0e179c3e4da41"
  }, {
    "url": "index.html",
    "revision": "a230a60e0365f9a913f1cfd321775592"
  }, {
    "url": "icon.svg",
    "revision": "2f36c1f6435c7991da426a0a07a9f70e"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "36c1565cef65f8c00bbe446de0d05253"
  }, {
    "url": "src/assets/sprites/iron_man_portrait_hd.png",
    "revision": "2ab19f54388a0690a9e0057f5b4d6eb3"
  }, {
    "url": "src/assets/sprites/iron_man_hd.png",
    "revision": "27661e9b5e521fa6ba20ec8f790ecec8"
  }, {
    "url": "src/assets/sprites/doctor_doom_portrait_hd.png",
    "revision": "1bbbb934762e6fbf47bcfd02497d4caf"
  }, {
    "url": "src/assets/sprites/doctor_doom_hd.png",
    "revision": "6dc3d93658999934776f137a7f7144dd"
  }, {
    "url": "src/assets/images/skybox_helicarrier_1797431968155.jpg",
    "revision": "7ceaabe644c035900199d1320cb902b2"
  }, {
    "url": "src/assets/images/skybox_citadel_1797431968454.jpg",
    "revision": "7e48ad71c970c2367abb29566fe4d76c"
  }, {
    "url": "src/assets/images/skybox_bifrost_1797431967809.jpg",
    "revision": "c9b3101f0b8b758373e09ce09fa212d8"
  }, {
    "url": "src/assets/images/neo_tokyo_hd_stage_1797699723076.jpg",
    "revision": "14b70696da4669b031fb4897efebba5b"
  }, {
    "url": "src/assets/images/citadel_hd_stage_1797699725041.jpg",
    "revision": "082f019fd218adbdc949b475cf1818ef"
  }, {
    "url": "assets/skybox_helicarrier_1797431968155-a56S_48W.jpg",
    "revision": null
  }, {
    "url": "assets/skybox_bifrost_1797431967809-5B56xFQd.jpg",
    "revision": null
  }, {
    "url": "assets/neo_tokyo_hd_stage_1797699723076-CrNvMGjf.jpg",
    "revision": null
  }, {
    "url": "assets/iron_man_portrait_hd-C859uZ85.png",
    "revision": null
  }, {
    "url": "assets/iron_man_hd-BSPVwK72.png",
    "revision": null
  }, {
    "url": "assets/index-fGAwyl94.css",
    "revision": null
  }, {
    "url": "assets/index-Bz9x7qq1.js",
    "revision": null
  }, {
    "url": "assets/doctor_doom_portrait_hd--lnM4JAt.png",
    "revision": null
  }, {
    "url": "assets/doctor_doom_hd-DdKeTpZW.png",
    "revision": null
  }, {
    "url": "assets/citadel_hd_stage_1797699725041-CAC0p50l.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/file_000000008eb48210841990eaa69c3334_cec628b8.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_000000005b8481f593fb54a6bf06b8fd_2d13148b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261218-152716_73a9530f.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "36c1565cef65f8c00bbe446de0d05253"
  }, {
    "url": "icon.svg",
    "revision": "2f36c1f6435c7991da426a0a07a9f70e"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9a87059a0766efbb81e0e179c3e4da41"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9aa115197da784447bba40f2e02124f8"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2f0ef973338d7ee4d6e19c4df00965df"
  }, {
    "url": "manifest.webmanifest",
    "revision": "c15cef949f2ad8be33075b6b02ac16c8"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
