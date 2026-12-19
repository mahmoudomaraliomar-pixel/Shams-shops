/* يخلّي جداول لوحة التحكم تتحول لكروت على الموبايل من غير ما نغيّر admin.js.
   بيشتغل لوحده كل ما اللوحة ترسم من جديد (تغيير تاب أو لغة أو بيانات). */
(() => {
  const dash = document.getElementById('dash');
  if (!dash) return;
  const txt = c => c.textContent.trim();
  function tables() {
    dash.querySelectorAll('table:not(.rt)').forEach(tb => {
      const rows = [...tb.querySelectorAll('tr')];
      const ths = rows.length ? [...rows[0].children].filter(c => c.tagName === 'TH') : [];
      if (!ths.length) return;
      const heads = ths.map(txt), inv = heads[0] === ''; // الفاتورة: أول عمود صورة المنتج
      tb.classList.add('rt'); if (inv) tb.classList.add('inv');
      rows.slice(1).forEach(tr => [...tr.children].forEach((td, i) => {
        if (inv) {
          if (i === 0) td.classList.add('img');
          else if (i === 1) td.classList.add('nm');
          else { td.dataset.l = heads[i] || ''; if (i === heads.length - 1) td.classList.add('ln'); }
        } else if (i === 0) td.classList.add('nm');
        else if (!heads[i]) td.classList.add('act');
        else td.dataset.l = heads[i];
      }));
    });
  }
  function headers() {
    dash.querySelectorAll('.box > .row').forEach(r => {
      if (r.querySelector('select[onchange^="st("]')) r.classList.add('oh');
    });
  }
  let queued = false;
  const run = () => { queued = false; tables(); headers(); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(dash, { childList: true, subtree: true });
  run();
})();
