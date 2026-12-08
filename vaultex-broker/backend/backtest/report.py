"""Rapport HTML autonome (aucune dépendance externe, graphiques en SVG)."""
import html

import numpy as np
import pandas as pd

from backtest.runner import BacktestResult, StrategyReport

COLORS = {"bg": "#0B0F14", "card": "#131A22", "border": "#1F2A36", "text": "#E6EDF3", "muted": "#8B98A5",
          "buy": "#2FD482", "sell": "#FF8A8A", "accent": "#4C8DFF", "paper": "#F5B544"}

SUGGESTIONS = [
    "Exiger la confluence d'au moins 3 signaux indépendants (cerveau, phase 2 bis) plutôt qu'un détecteur seul.",
    "Tester des unités de temps plus longues (4 h) : les frais pèsent moins sur des mouvements plus amples.",
    "Élargir le stop (2 × ATR) et viser 3 R : moins de sorties sur le bruit, gains moyens plus grands.",
    "Durcir le filtre de régime (ADX > 25) et éviter les week-ends à faible liquidité.",
    "Préférer les ordres limites à l'entrée (frais maker plus bas, pas de slippage).",
    "Laisser le méta-labeling (phase 3) filtrer les signaux historiquement peu fiables.",
]


def pct(x: float | None, digits: int = 1) -> str:
    if x is None or not np.isfinite(x):
        return "—"
    return f"{x * 100:+.{digits}f} %".replace(".", ",")


def num(x: float | None, digits: int = 2, signed: bool = False) -> str:
    if x is None or not np.isfinite(x):
        return "∞" if x == float("inf") else "—"
    return (f"{x:+.{digits}f}" if signed else f"{x:.{digits}f}").replace(".", ",")


def svg_curve(curve: pd.Series, initial: float, width: int = 560, height: int = 140) -> str:
    if curve is None or len(curve) < 2:
        return f'<svg width="{width}" height="{height}"><text x="10" y="70" fill="{COLORS["muted"]}">Pas assez de trades</text></svg>'
    t = (curve.index - curve.index[0]).total_seconds().to_numpy()
    t = t / t.max() if t.max() > 0 else t
    v = curve.to_numpy()
    lo, hi = min(v.min(), initial), max(v.max(), initial)
    span = hi - lo or 1.0
    xs = 8 + t * (width - 16)
    ys = 8 + (1 - (v - lo) / span) * (height - 16)
    points = " ".join(f"{x:.1f},{y:.1f}" for x, y in zip(xs, ys))
    y0 = 8 + (1 - (initial - lo) / span) * (height - 16)
    color = COLORS["buy"] if v[-1] >= initial else COLORS["sell"]
    return (f'<svg width="100%" viewBox="0 0 {width} {height}" preserveAspectRatio="none">'
            f'<line x1="8" x2="{width - 8}" y1="{y0:.1f}" y2="{y0:.1f}" stroke="{COLORS["border"]}" stroke-dasharray="4 4"/>'
            f'<polyline fill="none" stroke="{color}" stroke-width="2" points="{points}"/></svg>')


def strategy_row(s: StrategyReport) -> str:
    badge = '<span class="badge on">ACTIVE</span>' if s.enabled else '<span class="badge off">COUPÉE</span>'
    if s.metrics is None:
        return (f"<tr><td>{html.escape(s.label)}</td><td>{s.timeframe}</td><td>{badge}</td>"
                f'<td colspan="9" class="muted">{html.escape(s.verdict)}</td></tr>')
    m = s.metrics
    cls = "pos" if m.expectancy_r > 0 else "neg"
    return (f"<tr><td>{html.escape(s.label)}</td><td>{s.timeframe}</td><td>{badge}</td><td>{m.trades}</td>"
            f"<td>{num(m.win_rate * 100, 1)} %</td><td class='{cls}'>{num(m.expectancy_r, 3, True)} R</td>"
            f"<td class='{cls}'>{pct(m.expectancy_pct, 2)}</td><td>{num(m.profit_factor)}</td>"
            f"<td>{pct(m.total_return)}</td><td>{pct(-m.max_drawdown)}</td><td>{num(m.sharpe)}</td>"
            f"<td>{num(s.in_sample[1], 3, True)} / {num(s.out_of_sample[1], 3, True)}</td></tr>")


def render_html(result: BacktestResult) -> str:
    synthetic = result.data_source != "db"
    banner = ""
    if synthetic:
        banner += ('<div class="alert paper"><b>DONNÉES SYNTHÉTIQUES</b> — marché fictif généré pour tester le moteur. '
                   "Aucune conclusion de rentabilité ne peut en être tirée. Relancer avec <code>--source db</code> "
                   "après le téléchargement des bougies réelles.</div>")
    if not result.any_positive:
        items = "".join(f"<li>{html.escape(s)}</li>" for s in SUGGESTIONS)
        banner += ('<div class="alert neg"><b>Aucune stratégie n\'a une espérance positive après frais.</b> '
                   "Rien n'est activé. Ajustements proposés avant d'aller plus loin :<ul>" + items + "</ul></div>")
    else:
        names = ", ".join(s.label for s in result.strategies if s.enabled)
        if synthetic:
            banner += (f'<div class="alert paper">Espérance positive sur ce marché fictif : {html.escape(names)}. '
                       "Non retenu : seul un backtest sur bougies réelles peut activer une stratégie.</div>")
        else:
            banner += f'<div class="alert pos"><b>Stratégies retenues :</b> {html.escape(names)}</div>'

    rows = "".join(strategy_row(s) for s in result.strategies)
    curves = "".join(
        f'<div class="card"><h3>{html.escape(s.label)} <span class="muted">· {s.metrics.trades} trades · '
        f'{pct(s.metrics.total_return)}</span></h3>{svg_curve(s.portfolio.equity_curve, s.portfolio.initial_equity)}'
        f'<p class="muted">{html.escape(s.verdict)}</p></div>'
        for s in result.strategies if s.metrics is not None
    )
    pair_rows = ""
    for s in result.strategies:
        for pair, m in s.per_pair.items():
            if m.trades == 0:
                continue
            cls = "pos" if m.expectancy_r > 0 else "neg"
            pair_rows += (f"<tr><td>{html.escape(s.label)}</td><td>{pair}</td><td>{m.trades}</td>"
                          f"<td>{num(m.win_rate * 100, 1)} %</td><td class='{cls}'>{num(m.expectancy_r, 3, True)} R</td>"
                          f"<td>{pct(m.total_return)}</td><td>{pct(-m.max_drawdown)}</td></tr>")
    bh_rows = "".join(f"<tr><td>{p}</td><td>{pct(r)}</td><td>{pct(-dd)}</td></tr>"
                      for p, (r, dd) in result.buy_and_hold.items())
    regimes = " · ".join(f"{k} {v * 100:.0f} %" for k, v in sorted(result.regime_share.items()))
    c = COLORS
    return f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vaultex Broker — Backtest des détecteurs</title>
<style>
body{{background:{c['bg']};color:{c['text']};font-family:Inter,system-ui,sans-serif;margin:0;padding:32px;line-height:1.5}}
h1,h2,h3{{font-family:'Space Grotesk',Inter,sans-serif;font-weight:600}} h1{{margin:0 0 4px}}
.muted{{color:{c['muted']}}} .pos{{color:{c['buy']}}} .neg{{color:{c['sell']}}}
.card{{background:{c['card']};border:1px solid {c['border']};border-radius:16px;padding:16px 20px;margin:12px 0}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:12px}}
table{{width:100%;border-collapse:collapse;font-size:14px}} th,td{{padding:8px;border-bottom:1px solid {c['border']};text-align:right}}
th:first-child,td:first-child{{text-align:left}} th{{color:{c['muted']};font-weight:500}}
.badge{{border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;border:1px solid}}
.badge.on{{color:{c['buy']};border-color:{c['buy']}}} .badge.off{{color:{c['muted']};border-color:{c['border']}}}
.alert{{border-radius:12px;padding:12px 16px;margin:12px 0;border:1px solid}}
.alert.paper{{border-color:{c['paper']};color:{c['paper']}}} .alert.neg{{border-color:{c['sell']}}} .alert.pos{{border-color:{c['buy']}}}
code{{background:{c['border']};padding:1px 6px;border-radius:6px}}
</style></head><body>
<h1>Backtest des détecteurs</h1>
<p class="muted">Période : {result.start:%d/%m/%Y} → {result.end:%d/%m/%Y} · Paires : {', '.join(result.pairs)} ·
Source : {'synthétique' if synthetic else 'bougies réelles (base)'} · Régimes BTC : {regimes}</p>
{banner}
<div class="card"><h2>Résumé par stratégie</h2>
<table><tr><th>Stratégie</th><th>UT</th><th>Statut</th><th>Trades</th><th>Réussite</th><th>Espérance</th>
<th>Espérance / capital</th><th>Profit factor</th><th>Rendement</th><th>Drawdown max</th><th>Sharpe</th>
<th>Espérance in / hors échantillon</th></tr>{rows}</table></div>
<h2>Courbes du capital (10 000 $ de départ)</h2><div class="grid">{curves}</div>
<div class="card"><h2>Détail par paire</h2><table><tr><th>Stratégie</th><th>Paire</th><th>Trades</th><th>Réussite</th>
<th>Espérance</th><th>Rendement</th><th>Drawdown max</th></tr>{pair_rows}</table></div>
<div class="card"><h2>Référence : achat-conservation</h2><table><tr><th>Paire</th><th>Rendement</th><th>Drawdown max</th></tr>
{bh_rows}</table></div>
<div class="card"><h2>Hypothèses</h2><ul class="muted">
<li>Frais {num(result.costs.fee * 100)} % par exécution, slippage {num(result.costs.slippage * 100)} % sur les ordres au marché.</li>
<li>Entrée à l'ouverture de la bougie suivant le signal ; stop à 1,5 × ATR ; 50 % vendus à 2 R ; stop suiveur à 1 × ATR sur le reste.</li>
<li>Stop prioritaire si stop et objectif sont touchés dans la même bougie ; sortie au prix d'ouverture en cas de gap.</li>
<li>Spot uniquement : seuls les signaux d'achat sont tradés. Pas d'achat sous l'EMA 200 en 4 h sauf force &gt; 85.</li>
<li>Risque 1 % du capital par trade, 3 positions au plus, aucun levier.</li>
<li>Hors échantillon : les {100 - int(round((result.split - result.start) / (result.end - result.start) * 100))} % les plus récents de la période (depuis le {result.split:%d/%m/%Y}).</li>
<li>Activation : au moins 30 trades, espérance positive sur la période ET hors échantillon.</li>
<li>Drawdown calculé sur le capital réalisé (à la clôture des trades).</li></ul></div>
<p class="muted">Le trading crypto comporte un risque de perte en capital. Les performances passées ne préjugent pas des performances futures.</p>
</body></html>"""
