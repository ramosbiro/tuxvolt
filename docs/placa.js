const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const calmo = matchMedia('(prefers-reduced-motion:reduce)').matches, raiz = document.documentElement, prende = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
let lg = new URLSearchParams(location.search).get('lang') || localStorage.getItem('idioma') || (navigator.language.startsWith('pt') ? 'pt' : 'en');
const T = (pt, en) => (lg === 'pt' ? pt : en);

/* ---- trilhas: descem de um circuito ao outro, com curvas de 45 graus ---- */
const svg = $('#trilhas'), ponta = $('.ponta'); let vivas = [], H, W;
function tracar() {
    W = raiz.clientWidth; H = innerHeight;
    const alto = document.body.offsetHeight, topo = (e) => { let y = 0; for (let n = e; n; n = n.offsetParent) y += n.offsetTop; return y; };
    svg.setAttribute('width', W); svg.setAttribute('height', alto);
    const cis = $$('.ci'), cam = $('#camadas'), esq = (f) => Math.round(W * f), pts = [[esq(0.12), topo($('#inicio')) + $('#inicio').offsetHeight * 0.86]];
    const passa = (e, a, b) => { const y = topo(e); pts.push([esq(a), y - 12], [esq(a), y + 20], [esq(b), y + e.offsetHeight - 20], [esq(b), y + e.offsetHeight + 14]); };
    passa(cis[0], 0.3, 0.72); passa(cis[1], 0.24, 0.5);
    { const y = topo(cam), x = W > 820 ? esq(0.5) : W - 14; pts.push([x, y + 40], [x, y + cam.offsetHeight - 30]); }
    passa(cis[2], 0.7, 0.3); passa(cis[3], 0.6, 0.5);
    pts.push([esq(0.5), topo($('#fim')) + $('#fim').offsetHeight * 0.16]);
    const passo = W > 820 ? 17 : 11, vias = [-1, 0, 1].map((k) => {
        let d = `M${pts[0][0] + k * passo} ${pts[0][1]}`;
        for (let i = 1; i < pts.length; i++) {
            const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], dx = x1 - x0, dy = y1 - y0;
            if (Math.abs(dx) < 2) { d += `V${y1}`; continue; }
            // desce, vira 45 graus, corre na horizontal se faltar altura, e desce de novo
            const c = Math.min(Math.abs(dx) / 2, dy * 0.3, 70), s = Math.sign(dx), meio = y0 + dy / 2 - k * s * passo * 0.8;
            d += `V${meio - c}L${x0 + k * passo + s * c} ${meio}H${x1 + k * passo - s * c}L${x1 + k * passo} ${meio + c}V${y1}`;
        }
        return d;
    });
    const [a, b] = [pts[0], pts.at(-1)], furos = [-1, 0, 1].flatMap((k) => [[a[0] + k * passo, a[1]], [b[0] + k * passo, b[1]]]);
    $('.base').innerHTML = vias.map((d) => `<path d="${d}"/>`).join('') + furos.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6"/>`).join('');
    $('.viva').innerHTML = vias.map((d) => `<path d="${d}"/>`).join('');
    vivas = $$('.viva path').map((p) => {
        const t = p.getTotalLength(), n = 400, tab = []; // altura de cada ponto do caminho: onde a corrente está em cada rolagem
        for (let i = 0; i <= n; i++) tab.push(p.getPointAtLength((t * i) / n).y);
        p.style.strokeDasharray = `${t} ${t}`;
        return { p, t, tab, n };
    });
    rolar();
}
const ate = (v, y) => { let i = v.tab.findIndex((q) => q >= y); if (i < 0) return v.t; if (!i) return 0; const a = v.tab[i - 1], b = v.tab[i]; return ((i - 1 + (b > a ? (y - a) / (b - a) : 1)) / v.n) * v.t; };
const camadas = $('#camadas'), itens = $$('.lista li'), cams = ['.tela', '.teclado', '.placa', '.ventos', '.bateria', '.base'].map((c) => $(`.maquina ${c}`)), etapas = $$('.etapas li');
function rolar() {
    const fim = scrollY + H >= document.body.offsetHeight - 40, y = scrollY + H * 0.68;
    vivas.forEach((v, k) => { const l = fim ? v.t : ate(v, y - Math.abs(k - 1) * 34); v.p.style.strokeDashoffset = v.t - l; if (k === 1) { const q = v.p.getPointAtLength(l); ponta.setAttribute('cx', q.x); ponta.setAttribute('cy', q.y); ponta.style.opacity = l > 2 ? 1 : 0; } });
    const p = prende((scrollY - camadas.offsetTop + H * 0.35) / (camadas.offsetHeight - H * 0.8)), abre = prende(p * 2.4), n = Math.min(4, Math.max(0, Math.floor((p - 0.22) / 0.15)));
    const s = abre * abre * (3 - 2 * abre), vao = s * Math.min(H * 0.135, W * 0.13);
    cams.forEach((c, i) => { c.style.transform = `translateZ(${(5 - i) * (vao + 5) - vao * 3}px)`; c.classList.toggle('agora', i === n && p > 0.2); });
    itens.forEach((l, i) => l.classList.toggle('agora', i === n && p > 0.2));
    const r = $('.etapas').getBoundingClientRect(); etapas.forEach((e, i) => e.classList.toggle('acesa', (H * 0.85 - r.top) / (H * 0.5) > i / 5));
}
let pedido = 0; const pedir = () => { pedido ||= requestAnimationFrame(() => { pedido = 0; rolar(); }); };

/* ---- o que o navegador conta sobre este aparelho (nada é enviado) ---- */
let hz = 0, carga = null, video = '';
try {
    const g = document.createElement('canvas').getContext('webgl'), x = g?.getExtension('WEBGL_debug_renderer_info');
    video = String((x && g.getParameter(x.UNMASKED_RENDERER_WEBGL)) || g?.getParameter(g.RENDERER) || '');
    const m = video.match(/^ANGLE \([^,]+, (.+?)(?: \(0x[\da-f]+\))?(?: Direct3D.*| \(.*|, .*)?\)$/i); if (m) video = m[1];
    g?.getExtension('WEBGL_lose_context')?.loseContext();
} catch { /* sem WebGL: a linha não aparece */ }
const sistema = () => { const u = navigator.userAgent; return /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'macOS' : ''; };
function leituras() {
    const d = devicePixelRatio || 1, l = [
        [T('Sistema', 'System'), sistema()],
        [T('Processador', 'Processor'), navigator.hardwareConcurrency && T(`${navigator.hardwareConcurrency} linhas de execução`, `${navigator.hardwareConcurrency} threads`)],
        [T('Memória', 'Memory'), navigator.deviceMemory && T(`${navigator.deviceMemory} GB ou mais`, `${navigator.deviceMemory} GB or more`)],
        [T('Placa de vídeo', 'Graphics'), video],
        [T('Tela', 'Screen'), `${Math.round(screen.width * d)} × ${Math.round(screen.height * d)}${hz ? `, ${hz} Hz` : ''}`],
        [T('Bateria', 'Battery'), carga && `${Math.round(carga.level * 100)}%${carga.charging ? T(', carregando', ', charging') : ''}`],
    ].filter((x) => x[1]), dl = $('.leituras');
    dl.replaceChildren(...l.map(([a, b]) => { const q = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; q.append(t, v); return q; }));
}
navigator.getBattery?.().then((b) => { carga = b; b.onlevelchange = b.onchargingchange = leituras; leituras(); }).catch(() => {});

/* ---- curva da ventoinha: simulação ---- */
const PERFIS = [[[30, 0], [50, 12], [65, 28], [80, 52], [95, 85]], [[30, 15], [50, 30], [65, 48], [80, 72], [95, 100]], [[30, 40], [50, 58], [65, 78], [80, 94], [95, 100]]], LUZES = ['#6fd3c4', '#f0a35a', '#ff6a4d'];
const curva = $('#curva'), X = (t) => (t - 20) * 6.25, Y = (f) => 280 - f * 2.8; let pontos = [], temp = 48, vent = 30, angulo = 0;
$('.grade').innerHTML = [20, 40, 60, 80, 100].map((t) => `<path d="M${X(t)} 0V280"/><text x="${X(t)}" y="303" text-anchor="middle">${t}°</text>`).join('') + [0, 25, 50, 75, 100].map((f) => `<path d="M0 ${Y(f)}H500"/><text x="-8" y="${Y(f) + 4}" text-anchor="end">${f}%</text>`).join('');
$('.pontos').innerHTML = '<g tabindex="0" role="slider"><circle class="toque" r="26"/><circle r="9"/></g>'.repeat(5);
$('#helice g').innerHTML = Array.from({ length: 9 }, (_, i) => `<path d="M-6-22C-22-50-14-78 14-86C22-68 12-44 10-20Z" transform="rotate(${i * 40})"/>`).join('');
$('.teclas').innerHTML = '<i></i>'.repeat(56);
const teclas = $$('.teclas i'), pegas = $$('.pontos g');
const forca = (t) => { if (t <= pontos[0][0]) return pontos[0][1]; for (let i = 1; i < 5; i++) if (t <= pontos[i][0]) { const [a, b] = [pontos[i - 1], pontos[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); } return pontos[4][1]; };
function curvar() {
    const d = `M0 ${Y(pontos[0][1])}L${pontos.map(([t, f]) => `${X(t)} ${Y(f)}`).join('L')}L500 ${Y(pontos[4][1])}`;
    $('.linha').setAttribute('d', d); $('.area').setAttribute('d', `${d}V280H0Z`);
    pegas.forEach((g, i) => { const [t, f] = pontos[i]; g.setAttribute('transform', `translate(${X(t)} ${Y(f)})`); g.setAttribute('aria-label', `${t} °C`); g.setAttribute('aria-valuemin', 0); g.setAttribute('aria-valuemax', 100); g.setAttribute('aria-valuenow', Math.round(f)); });
}
function mudar(i, f) { // a curva nunca desce: quanto mais quente, mais vento
    pontos[i][1] = prende(f, 0, 100);
    for (let k = i + 1; k < 5; k++) pontos[k][1] = Math.max(pontos[k][1], pontos[k - 1][1]);
    for (let k = i - 1; k >= 0; k--) pontos[k][1] = Math.min(pontos[k][1], pontos[k + 1][1]);
    $$('.perfis button').forEach((b) => b.setAttribute('aria-pressed', false)); curvar();
}
function perfil(n) { pontos = PERFIS[n].map((p) => [...p]); raiz.style.setProperty('--luz', LUZES[n]); $$('.perfis button').forEach((b, i) => b.setAttribute('aria-pressed', i === n)); curvar(); }
$$('.perfis button').forEach((b, i) => b.addEventListener('click', () => perfil(i)));
pegas.forEach((g, i) => {
    let pega = false;
    g.addEventListener('pointerdown', (e) => { pega = true; g.setPointerCapture(e.pointerId); e.preventDefault(); });
    g.addEventListener('pointermove', (e) => { if (!pega) return; const r = curva.getBoundingClientRect(); mudar(i, (280 - (((e.clientY - r.top) / r.height) * 330 - 14)) / 2.8); });
    ['pointerup', 'pointercancel'].forEach((t) => g.addEventListener(t, () => { pega = false; }));
    g.addEventListener('keydown', (e) => { const d = { ArrowUp: 4, ArrowRight: 4, ArrowDown: -4, ArrowLeft: -4 }[e.key]; if (d) { e.preventDefault(); mudar(i, pontos[i][1] + d); } });
});
const barra = $('.carga input'); barra.addEventListener('input', () => { $('.carga output').textContent = `${barra.value}%`; });

/* ---- laço: só trabalha quando o painel ou a ventoinha estão na tela ---- */
const visto = new Set(), olho = new IntersectionObserver((l) => l.forEach((x) => (x.isIntersecting ? visto.add(x.target.id) : visto.delete(x.target.id)))); olho.observe($('#pc')); olho.observe($('#ventoinha'));
const graf = $('#grafico'), gx = graf.getContext('2d'), tempos = []; let antes = 0, conta = 0;
function laco(t) {
    requestAnimationFrame(laco);
    const dt = t - antes; antes = t;
    if (!visto.size || dt > 500 || dt <= 0) return;
    tempos.push(dt); if (tempos.length > 180) tempos.shift();
    conta++;
    if (visto.has('pc') && (!calmo || conta % 30 === 0)) {
        const w = graf.clientWidth, e = Math.min(devicePixelRatio || 1, 2); if (graf.width !== Math.round(w * e)) { graf.width = w * e; graf.height = 120 * e; }
        gx.setTransform(e, 0, 0, e, 0, 0); gx.clearRect(0, 0, w, 120); gx.strokeStyle = getComputedStyle(raiz).getPropertyValue('--luz'); gx.lineWidth = 2.5; gx.lineJoin = 'round'; gx.beginPath();
        tempos.forEach((q, i) => gx.lineTo((i / 179) * w, 112 - prende(1000 / q / 165) * 104)); gx.stroke();
    }
    if (conta % 30 === 0) {
        const o = [...tempos].sort((a, b) => a - b), m = Math.round(1000 / o[o.length >> 1]); $('.fps').textContent = m;
        const r = [30, 48, 60, 75, 90, 120, 144, 165, 240].reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)); if (conta > 90 && r !== hz) { hz = r; leituras(); }
    }
    if (visto.has('ventoinha')) {
        const s = dt / 1000, alvo = 34 + barra.value * 0.78 - vent * 0.22;
        temp += (alvo - temp) * Math.min(1, s * 0.55); vent += (forca(temp) - vent) * Math.min(1, s * 1.6);
        const rpm = Math.round((vent * 52) / 10) * 10; if (!calmo) { angulo = (angulo + rpm * s * 0.28) % 360; $('#helice g').setAttribute('transform', `rotate(${angulo.toFixed(1)})`); }
        if (conta % 8 === 0) { $('.rpm').textContent = rpm; $('.temp').textContent = Math.round(temp); $('.agora').setAttribute('d', `M${X(temp).toFixed(1)} 280V${Y(vent).toFixed(1)}`); if (!calmo) teclas.forEach((k, i) => k.style.setProperty('--b', (0.5 + 0.5 * Math.sin(t / 420 - (i % 28) * 0.42)).toFixed(2))); }
    }
}
function traduzir() {
    raiz.lang = lg === 'pt' ? 'pt-BR' : 'en';
    $$('[data-en]').forEach((e) => { e.dataset.pt ??= e.textContent; e.textContent = lg === 'pt' ? e.dataset.pt : e.dataset.en; });
    $('.idioma').textContent = lg === 'pt' ? 'EN' : 'PT'; $('.idioma').setAttribute('aria-label', lg === 'pt' ? 'English' : 'Português'); $('.perfis').setAttribute('aria-label', T('Perfil', 'Profile'));
    leituras();
}
$('.idioma').addEventListener('click', () => { lg = lg === 'pt' ? 'en' : 'pt'; localStorage.setItem('idioma', lg); traduzir(); tracar(); });
perfil(1); traduzir(); tracar(); requestAnimationFrame(laco);
addEventListener('scroll', pedir, { passive: true });
new ResizeObserver(() => tracar()).observe(document.body);
document.fonts?.ready.then(tracar);
