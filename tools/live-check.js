// Paste into the DevTools console on a claude.ai chat to see which page hooks JAWDE can find.
// Anything reported as 0, false or empty needs its line in the SEL table of src/content.js updated.
(() => {
  const q = (s) => document.querySelectorAll(s).length;
  const labels = (re) => [...document.querySelectorAll('button')]
    .map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter((t) => re.test(t));
  const statuses = [...document.querySelectorAll('[role="status"], [aria-live]')]
    .filter((s) => !s.closest('#jawde-root, #jawde-dialog')).map((s) => s.textContent.trim()).filter(Boolean);
  const report = {
    feed: q('[role="feed"]'),
    articles: q('[role="feed"] [role="article"]'),
    setsize: document.querySelector('[role="feed"] [role="article"]')?.getAttribute('aria-setsize') ?? null,
    hiddenHeadings: [...document.querySelectorAll('[role="feed"] :is(h2, h3).sr-only')].map((h) => `${h.tagName} ${h.textContent.trim().slice(0, 40)}`).slice(-2),
    userMessages: q('[data-testid="user-message"]'),
    replies: q('[data-testid="assistant-message"], div[data-is-streaming]'),
    replyText: q('.standard-markdown, .progressive-markdown, .font-claude-response, .font-claude-response-body'),
    streamingNow: q('[data-is-streaming="true"]'),
    composers: [...document.querySelectorAll('[data-testid="chat-input"]')].map((e) => (e.checkVisibility({ opacityProperty: true }) ? 'shown' : 'hidden')),
    sendButton: q('[data-testid="chat-input-send"]'),
    stopButton: labels(/^stop/i),
    dictateButton: labels(/dictat/i),
    claudeStatusText: statuses,
    pageHeader: document.querySelector('[data-testid="page-header"]')?.innerText.split('\n')[0] ?? null,
    jawdeLoaded: !!document.getElementById('jawde-root'),
  };
  console.table(report);
  return report;
})();
