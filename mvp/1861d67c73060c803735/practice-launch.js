import { url } from './shell.js';
import { mountPractice } from './practice.js';

const touchScreen = matchMedia('(hover: none) and (pointer: coarse)');
const template = document.querySelector('#student-practice-launch');
const practiceURL = new URL(url('student/practice/'));

if (template && touchScreen.matches) {
  const styles = ['styles.css', 'coursework.css', 'study-room.css'].map(name => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(name, import.meta.url).href;
    link.media = 'not all';
    document.head.append(link);
    return link;
  });

  document.addEventListener('click', event => {
    if (event.defaultPrevented || !event.isTrusted || event.button !== 0 || event.ctrlKey
      || event.altKey || event.metaKey || event.shiftKey || document.body.dataset.view === 'practice') return;
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const next = new URL(link.href);
    if (next.origin !== practiceURL.origin || next.pathname !== practiceURL.pathname || !next.search) return;

    // Keep the original document so mobile browsers apply this tap to play().
    event.preventDefault();
    const fragment = template.content.cloneNode(true);
    const workspace = fragment.querySelector('#practice-workspace');
    // Preserve the original resources when the address bar moves to /practice/.
    for (const resource of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')) {
      resource.setAttribute('href', resource.href);
    }
    history.pushState(null, '', next);
    document.title = '英语自习室 · 老K学英语';
    document.body.dataset.view = 'practice';
    for (const node of document.body.children) node.hidden = true;
    for (const sheet of document.querySelectorAll('style, link[rel="stylesheet"]')) {
      sheet.media = styles.includes(sheet) ? 'all' : 'not all';
    }
    document.body.append(fragment);
    mountPractice(workspace);
    window.scrollTo(0, 0);
  });
}
