// Full-screen "versus" card shown while the 3D stadium, kits and crowd are prepared, so nothing pops in mid-match.
const css = (c) => '#' + c.toString(16).padStart(6, '0');
let el = null, off = 0;

const make = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; };
function badge(team) {
  const side = make('cu-team'), b = make('cu-badge', team.id === 'f17' ? '17' : team.short[0]), k = team.kit;
  b.style.background = `linear-gradient(90deg, ${css(k.jersey)} 38%, ${css(k.jerseyLight)} 38% 62%, ${css(k.jersey)} 62%)`; b.style.borderColor = css(k.trim);
  side.append(b, make('cu-name', team.name)); return side;
}

export const curtain = {
  /** { teams: [home, away] } for a match or { title } for a drill, plus a small line of text. */
  show({ teams, title, line }) {
    curtain.remove();
    el = make('cu');
    const row = make('cu-row');
    if (teams) row.append(badge(teams[0]), make('cu-vs', 'VS'), badge(teams[1])); else row.append(make('cu-title', title));
    const bar = make('cu-bar'); bar.append(make('cu-fill'));
    el.append(row, make('cu-line', line), bar);
    document.body.appendChild(el);
  },
  progress(f) { if (el) el.querySelector('.cu-fill').style.transform = `scaleX(${Math.min(1, f)})`; },
  hide() { if (!el) return; const e = el; el = null; e.classList.add('out'); off = setTimeout(() => e.remove(), 420); },
  remove() { clearTimeout(off); document.querySelectorAll('.cu').forEach((e) => e.remove()); el = null; },
};
