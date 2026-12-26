import pkg from '../package.json';

const asset = `${pkg.homepage}/releases/latest/download/x-minimal.user.js`;

export const header = (receiver?: string) => `// ==UserScript==
// @name         x–minimal
// @namespace    ${pkg.homepage}
// @version      ${pkg.version}
// @description  ${pkg.description}
// @author       ${pkg.author}
// @license      ${pkg.license}
// @homepageURL  ${pkg.homepage}
${receiver ? '' : `// @updateURL    ${asset}\n// @downloadURL  ${asset}\n`}// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://pro.x.com/*
// @icon         https://abs.twimg.com/favicons/twitter.3.ico
// @run-at       document-start
// @inject-into  page
// @noframes
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
${receiver ? `// @grant        GM_xmlhttpRequest\n// @connect      ${new URL(receiver).hostname}\n` : ''}// ==/UserScript==
`;
