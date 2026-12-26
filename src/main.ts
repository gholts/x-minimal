import stamp from './stamp';
import content from './x/index';

function start() {
  stamp.main();
  content.main();
}

if (document.documentElement) start();
else {
  new MutationObserver((_, observer) => {
    if (!document.documentElement) return;
    observer.disconnect();
    start();
  }).observe(document, { childList: true });
}
