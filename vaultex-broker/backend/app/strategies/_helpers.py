"""Outils internes partagés par les détecteurs."""
from collections.abc import Callable

import numpy as np
import pandas as pd


def fill_signals(
    sig: pd.DataFrame,
    mask: pd.Series,
    direction: int,
    strength: pd.Series,
    invalidation_price: pd.Series,
    reason: Callable[[int], str],
    invalidation: Callable[[int], str],
) -> None:
    """Remplit `sig` sur les bougies où `mask` est vrai (les textes ne sont construits que pour ces bougies)."""
    positions = np.flatnonzero(mask.fillna(False).to_numpy())
    if len(positions) == 0:
        return
    sig.iloc[positions, sig.columns.get_loc("direction")] = direction
    sig.iloc[positions, sig.columns.get_loc("strength")] = np.clip(strength.to_numpy()[positions], 0, 100)
    sig.iloc[positions, sig.columns.get_loc("invalidation_price")] = invalidation_price.to_numpy()[positions]
    reason_col, inval_col = sig.columns.get_loc("reason"), sig.columns.get_loc("invalidation")
    for pos in positions:
        sig.iat[pos, reason_col] = reason(pos)
        sig.iat[pos, inval_col] = invalidation(pos)
