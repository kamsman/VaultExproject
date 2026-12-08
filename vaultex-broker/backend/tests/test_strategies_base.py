import numpy as np
import pandas as pd

from app.strategies.base import align_higher_timeframe, fmt_price, fresh


def test_fresh_only_first_bar():
    s = pd.Series([False, True, True, False, True])
    assert fresh(s).tolist() == [False, True, False, False, True]


def test_align_higher_timeframe_has_no_lookahead():
    base = pd.DataFrame(index=pd.date_range("2024-01-01", periods=12, freq="1h", tz="UTC"))
    higher = pd.DataFrame({"v": [1.0, 2.0, 3.0]},
                          index=pd.date_range("2024-01-01", periods=3, freq="4h", tz="UTC"))
    aligned = align_higher_timeframe(base, "1h", higher, "4h")["v"]
    # La bougie 4 h de 00:00 n'est connue qu'à 04:00, c'est-à-dire à la clôture de la bougie 1 h de 03:00
    assert aligned.iloc[:3].isna().all()
    assert aligned.iloc[3] == 1.0
    assert aligned.iloc[6] == 1.0
    assert aligned.iloc[7] == 2.0
    assert aligned.iloc[11] == 3.0


def test_fmt_price_french():
    assert fmt_price(3482.1) == "3 482,10"
    assert fmt_price(1.5) == "1,5000"
    assert fmt_price(0.16421) == "0,164210"
    assert np.isfinite(1)
