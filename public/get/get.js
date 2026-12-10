// Logic for /get.html. External file: the site's CSP (minzo-auth.config.mjs) is
// script-src 'self', which blocks inline <script> (the page rendered blank).
(function () {
  // App Store Connect -> App Analytics -> Campaign link generator, the pt= value.
  // Without it the App Store link still works but App Store Connect cannot
  // attribute the install to the campaign.
  var PROVIDER_TOKEN = '129552724';
  var APP_STORE_ID = '6818757103';
  var PLAY_ID = 'com.minzoai.mobile';

  var raw = new URLSearchParams(location.search).get('c') || '';
  var code = /^[a-z0-9_-]{3,40}$/i.test(raw) ? raw.toLowerCase() : '';

  var shareLink = 'https://www.minzoai.com/get.html' + (code ? '?c=' + code : '');
  var playUrl = 'https://play.google.com/store/apps/details?id=' + PLAY_ID +
    (code ? '&referrer=' + encodeURIComponent('minzo_ref=' + code) : '');
  var appStoreUrl = 'https://apps.apple.com/app/apple-store/id' + APP_STORE_ID +
    '?mt=8' + (PROVIDER_TOKEN ? '&pt=' + PROVIDER_TOKEN : '') + (code ? '&ct=' + code : '');

  var ua = navigator.userAgent || '';
  var isAndroid = /android/i.test(ua);
  // iPadOS reports itself as a Mac; touch support tells them apart.
  var isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

  if (isAndroid) {
    location.replace(playUrl);
    return;
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    }
    legacyCopy(text);
    return Promise.resolve();
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  if (isIOS) {
    document.getElementById('ios').hidden = false;
    document.getElementById('iosGet').addEventListener('click', function () {
      // Safari only allows clipboard writes inside a tap, hence the button.
      var go = function () { location.href = appStoreUrl; };
      if (!code) { go(); return; }
      copy(shareLink).then(go, go);
    });
    return;
  }

  document.getElementById('other').hidden = false;
  document.getElementById('appStore').href = appStoreUrl;
  document.getElementById('playStore').href = playUrl;
})();
