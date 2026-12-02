// Better Instagram Website – runs only inside the extension's own Instagram frame.
// background.js already tells Instagram's server this is a Galaxy Tab (mobile site).
// This makes the page's own JavaScript agree: inside a frame it would otherwise
// see the desktop browser and the real (landscape) monitor, and Instagram's story
// camera then refuses with "Rotate your device to add to your story".
(() => {
  if (window === window.top || window.name !== 'ss-phone') return;

  const UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const def = (obj, prop, get) => { try { Object.defineProperty(obj, prop, { get, configurable: true }); } catch {} };

  // Browser identity: Chrome on an Android tablet.
  const N = Navigator.prototype;
  def(N, 'userAgent', () => UA);
  def(N, 'appVersion', () => UA.slice(UA.indexOf('/') + 1));
  def(N, 'platform', () => 'Linux armv8l');
  const brands = [{ brand: 'Chromium', version: '131' }, { brand: 'Google Chrome', version: '131' }, { brand: 'Not_A Brand', version: '24' }];
  const uaData = {
    brands, mobile: true, platform: 'Android',
    getHighEntropyValues: async () => ({ brands, mobile: true, platform: 'Android', platformVersion: '14.0.0', model: 'SM-X710', architecture: 'arm', bitness: '64' }),
    toJSON: () => ({ brands, mobile: true, platform: 'Android' }),
  };
  def(N, 'userAgentData', () => uaData);

  // Screen = the portrait frame, not the landscape monitor.
  const S = Screen.prototype;
  def(S, 'width', () => window.innerWidth);
  def(S, 'height', () => window.innerHeight);
  def(S, 'availWidth', () => window.innerWidth);
  def(S, 'availHeight', () => window.innerHeight);
  const orientation = {
    type: 'portrait-primary', angle: 0, onchange: null,
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    lock: async () => {}, unlock() {},
  };
  def(S, 'orientation', () => orientation);
  def(window, 'orientation', () => 0);

  // Hide the page scrollbar, as on a real tablet (scrolling still works).
  const hideBars = () => {
    const st = document.createElement('style');
    st.textContent = 'html{scrollbar-width:none}html::-webkit-scrollbar{display:none}';
    (document.head || document.documentElement).appendChild(st);
  };
  if (document.documentElement) hideBars(); else document.addEventListener('DOMContentLoaded', hideBars, { once: true });
})();
