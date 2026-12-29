/**
 * Computes Upper-Band P/E, GMP ±5%/±10%/±15% Scenario P/E via the standard SEBI ICDR
 * formula [Listing P/E = Upper-Band P/E × (Scenario Listing Price ÷ Upper Band Price)],
 * Peer comparison & fair-value parity price, and Apply / Neutral / Avoid Verdict.
 */
export function computeValuationAndVerdict({ nseDetail, igDetail, gmpData, sebiDoc, rhpBasis }) {
  const upperBand = nseDetail?.issueInfo?.upperBand ?? null;
  const lowerBand = nseDetail?.issueInfo?.lowerBand ?? null;
  const avgGmp = Number(gmpData?.averageGmpInr || 0);

  const vMetrics = igDetail?.valuationMetrics || {};
  const epsPre = vMetrics.epsPre ?? rhpBasis?.extractedEps ?? null;
  const epsPost = vMetrics.epsPost ?? epsPre ?? null;
  const effectiveEps = epsPost || epsPre || null;
  const marketCapCr = vMetrics.marketCapCr ?? null;
  const peerAvgPe = vMetrics.peerAvgPe ?? null;

  const upperBandPePre =
    vMetrics.pePre ?? (upperBand && epsPre && epsPre > 0 ? Number((upperBand / epsPre).toFixed(2)) : null);
  const upperBandPePost =
    vMetrics.pePost ?? (upperBand && epsPost && epsPost > 0 ? Number((upperBand / epsPost).toFixed(2)) : null);

  // Authoritative primary Upper-Band P/E multiple (prefers SEBI RHP Post-Issue P/E)
  const upperBandPe = upperBandPePost ?? upperBandPePre ?? null;
  const upperBandPeBasis = upperBandPePost !== null ? 'Post-Issue P/E' : upperBandPePre !== null ? 'Pre-Issue P/E' : 'N/A';

  const computePeAtPrice = (price) => {
    if (price === null || price === undefined) return null;
    if (upperBandPe !== null && upperBand && upperBand > 0) {
      return Number(((upperBandPe * price) / upperBand).toFixed(2));
    }
    if (effectiveEps && effectiveEps > 0) {
      return Number((price / effectiveEps).toFixed(2));
    }
    return null;
  };

  const compareWithPeers = (peVal) => {
    if (peVal === null || !peerAvgPe || peerAvgPe <= 0) {
      return { vsPeersPct: null, vsPeersTone: 'neutral', vsPeersLabel: 'Peers N/A' };
    }
    const diffPct = Number((((peVal - peerAvgPe) / peerAvgPe) * 100).toFixed(2));
    if (diffPct > 5) {
      return { vsPeersPct: diffPct, vsPeersTone: 'expensive', vsPeersLabel: `+${diffPct}% (Expensive)` };
    }
    if (diffPct < -5) {
      return { vsPeersPct: diffPct, vsPeersTone: 'discount', vsPeersLabel: `${diffPct}% (Discount)` };
    }
    return {
      vsPeersPct: diffPct,
      vsPeersTone: 'fair',
      vsPeersLabel: `${diffPct >= 0 ? '+' : ''}${diffPct}% (Fair)`,
    };
  };

  const gmpListingPrice = upperBand !== null ? Number((upperBand + avgGmp).toFixed(2)) : null;
  const gmpGainPct = upperBand && upperBand > 0 ? Number(((avgGmp / upperBand) * 100).toFixed(2)) : null;
  const listingPeBase = computePeAtPrice(gmpListingPrice);
  const listingPePeerComp = compareWithPeers(listingPeBase);

  // Price at which IPO P/E equals Peer Average P/E (useful benchmark for exit decisions)
  const fairExitPriceAtPeerPe =
    upperBand && upperBandPe && upperBandPe > 0 && peerAvgPe && peerAvgPe > 0
      ? Number(((upperBand * peerAvgPe) / upperBandPe).toFixed(2))
      : null;
  const fairExitGainPct =
    fairExitPriceAtPeerPe !== null && upperBand && upperBand > 0
      ? Number((((fairExitPriceAtPeerPe - upperBand) / upperBand) * 100).toFixed(2))
      : null;

  // Strictly calculate scenarios from GMP ±5%, ±10%, ±15% (plus listing-price swing if toggled)
  const offsets = [-0.15, -0.10, -0.05, 0, 0.05, 0.10, 0.15];
  const sensitivityMatrix =
    upperBand !== null
      ? offsets.map((delta) => {
          const pctLabel = delta === 0 ? 'Base (GMP)' : `${delta > 0 ? '+' : ''}${Math.round(delta * 100)}% GMP`;
          const adjustedGmpInr = Number((avgGmp * (1 + delta)).toFixed(2));
          const gmpOnlyAdjustedPrice = Number((upperBand + adjustedGmpInr).toFixed(2));
          const impliedListingPrice = Number((gmpListingPrice * (1 + delta)).toFixed(2));

          const peOnGmpShift = computePeAtPrice(gmpOnlyAdjustedPrice);
          const peOnListingVariance = computePeAtPrice(impliedListingPrice);
          const gmpGainVsUpperPct =
            upperBand > 0 ? Number((((gmpOnlyAdjustedPrice - upperBand) / upperBand) * 100).toFixed(2)) : null;
          const listingGainVsUpperPct =
            upperBand > 0 ? Number((((impliedListingPrice - upperBand) / upperBand) * 100).toFixed(2)) : null;

          const peerGmp = compareWithPeers(peOnGmpShift);
          const peerListing = compareWithPeers(peOnListingVariance);

          return {
            scenario: pctLabel,
            deltaPct: Math.round(delta * 100),
            adjustedGmpInr,
            gmpOnlyAdjustedPrice,
            impliedListingPrice,
            gmpGainVsUpperPct,
            listingGainVsUpperPct,
            peOnGmpShift,
            pePostEps: peOnGmpShift,
            peOnListingVariance,
            vsPeersPctOnGmp: peerGmp.vsPeersPct,
            vsPeersToneOnGmp: peerGmp.vsPeersTone,
            vsPeersLabelOnGmp: peerGmp.vsPeersLabel,
            vsPeersPctOnListing: peerListing.vsPeersPct,
            vsPeersToneOnListing: peerListing.vsPeersTone,
            vsPeersLabelOnListing: peerListing.vsPeersLabel,
          };
        })
      : [];

  // Score calculation (0-100) for Apply or Not recommendation
  const quotas = nseDetail?.bidding?.orderedQuotas || [];
  const qibQuota = quotas.find((q) => q.key === 'qib');
  const hniQuota = quotas.find((q) => q.key === 'hni');
  const retailQuota = quotas.find((q) => q.key === 'retail');
  const qibTimes = qibQuota?.realTimesSubscribed ?? qibQuota?.timesSubscribed ?? 0;
  const hniTimes = hniQuota?.realTimesSubscribed ?? hniQuota?.timesSubscribed ?? 0;
  const retailTimes = retailQuota?.realTimesSubscribed ?? retailQuota?.timesSubscribed ?? 0;
  const anchor = igDetail?.anchorBook || {};
  const fireRating = igDetail?.fireRating ?? 0;

  const totalQuotaShares = quotas.reduce((s, q) => s + (q.sharesOffered || 0), 0);
  const qibPct =
    igDetail?.reservation?.qibPct ??
    (totalQuotaShares > 0 && qibQuota?.sharesOffered
      ? Number(((qibQuota.sharesOffered / totalQuotaShares) * 100).toFixed(2))
      : null);
  const qibRedFlag = qibPct !== null && qibPct < 50;
  const severeQibTrap = qibPct !== null && qibPct < 20;

  let score = 40;
  const signals = [];

  if (qibRedFlag) {
    if (severeQibTrap) {
      score -= 22;
      signals.push({
        factor: 'QIB Reservation Red Flag (<50%)',
        status: 'negative',
        detail: `RED FLAG: QIB quota is only ${qibPct}% of net issue (< 50% norm) — high QIB subscription (${qibTimes}x) reflects a tiny QIB pool while Retail/HNI absorb the bulk!`,
      });
    } else {
      score -= 4;
      signals.push({
        factor: 'QIB Reservation Red Flag (<50%)',
        status: 'negative',
        detail: `RED FLAG: QIB quota is ${qibPct}% of net issue (below 50% threshold — check Market Maker / lot rounding split).`,
      });
    }
  }

  if (severeQibTrap) {
    if (qibTimes > 0) score += 2;
    signals.push({
      factor: 'QIB Demand',
      status: 'warning',
      detail: `${qibTimes}x QIB on only ${qibPct}% reservation — treat multiple cautiously`,
    });
  } else if (qibTimes >= 5) {
    score += 18;
    signals.push({ factor: 'QIB Demand', status: 'positive', detail: `Strong QIB subscription at ${qibTimes}x` });
  } else if (qibTimes >= 1) {
    score += 10;
    signals.push({ factor: 'QIB Demand', status: 'positive', detail: `Healthy QIB subscription at ${qibTimes}x` });
  } else if (qibTimes > 0) {
    score += 2;
    signals.push({ factor: 'QIB Demand', status: 'neutral', detail: `Early QIB participation (${qibTimes}x); watch final-day institutional surge` });
  } else {
    score -= 6;
    signals.push({ factor: 'QIB Demand', status: 'negative', detail: 'QIB subscription is 0.00x so far' });
  }

  if (hniTimes >= 3 || retailTimes >= 3) {
    score += 12;
    signals.push({ factor: 'HNI & Retail Momentum', status: 'positive', detail: `HNI ${hniTimes}x · Retail ${retailTimes}x` });
  } else if (hniTimes >= 0.5 || retailTimes >= 0.5) {
    score += 5;
    signals.push({ factor: 'HNI & Retail Momentum', status: 'neutral', detail: `Moderate demand (HNI ${hniTimes}x · Retail ${retailTimes}x)` });
  } else {
    score -= 5;
    signals.push({ factor: 'HNI & Retail Momentum', status: 'negative', detail: `Muted non-QIB demand (HNI ${hniTimes}x · Retail ${retailTimes}x)` });
  }

  if (anchor.hasMajorMutualFund && anchor.hasMajorBank) {
    score += 15;
    signals.push({ factor: 'Anchor Book Quality', status: 'positive', detail: `Backed by major Mutual Funds & Banks (${anchor.totalInvestors} anchors, ₹${anchor.totalAmountCr} Cr)` });
  } else if (anchor.hasMajorMutualFund || anchor.hasMajorBank) {
    score += 9;
    signals.push({ factor: 'Anchor Book Quality', status: 'positive', detail: `Institutional anchor participation (${anchor.matchedMutualFunds?.length || 0} MFs, ${anchor.matchedBanks?.length || 0} Banks)` });
  } else {
    score -= 14;
    signals.push({
      factor: 'Anchor Book Quality',
      status: 'negative',
      detail: anchor.anchorWarning || 'No major Mutual Fund or major Bank in Anchor Book',
    });
  }

  if (gmpGainPct !== null) {
    if (gmpGainPct >= 20) score += 15;
    else if (gmpGainPct >= 4) score += 7;
    else if (gmpGainPct > 0) score += 2;
    else score -= 12;
  }

  if (upperBandPe && peerAvgPe) {
    if (upperBandPe <= peerAvgPe * 0.9) {
      score += 10;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'positive', detail: `Issue P/E ${upperBandPe}x vs Peer Avg ${peerAvgPe}x (attractive discount)` });
    } else if (upperBandPe <= peerAvgPe * 1.15) {
      score += 4;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'neutral', detail: `Issue P/E ${upperBandPe}x roughly in line with Peer Avg ${peerAvgPe}x` });
    } else {
      score -= 10;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'negative', detail: `Expensive P/E (${upperBandPe}x vs Peer Avg ${peerAvgPe}x)` });
    }
  }

  if (fireRating >= 3) {
    score += 5;
  }

  score = Math.max(5, Math.min(98, Math.round(score)));

  let verdict = 'Neutral / Wait for Final-Day QIB';
  let verdictTone = 'neutral';
  if (score >= 72) {
    verdict = 'Apply (Strong Institutional & Listing Profile)';
    verdictTone = 'apply';
  } else if (score >= 58) {
    verdict = 'Selective Apply (Monitor Day-3 QIB)';
    verdictTone = 'apply-cautious';
  } else if (score < 42) {
    verdict = 'Avoid / High Valuation Risk';
    verdictTone = 'avoid';
  }

  return {
    upperBand,
    lowerBand,
    marketCapCr,
    qibPct,
    qibRedFlag,
    upperBandPe,
    upperBandPeBasis,
    upperBandPePre,
    upperBandPePost,
    peerAvgPe,
    peers: vMetrics.peers || [],
    kpis: vMetrics.kpis || [],
    gmpListingPrice,
    gmpGainPct,
    listingPeBase,
    listingPeVsPeersPct: listingPePeerComp.vsPeersPct,
    listingPeVsPeersTone: listingPePeerComp.vsPeersTone,
    listingPeVsPeersLabel: listingPePeerComp.vsPeersLabel,
    fairExitPriceAtPeerPe,
    fairExitGainPct,
    peFormula: 'Scenario P/E = Upper-Band P/E × (Scenario Price ÷ Upper Band Price)',
    sensitivityMatrix,
    sebiSource: sebiDoc?.primaryFiling || null,
    rhpBasis: rhpBasis || null,
    recommendation: {
      score,
      verdict,
      verdictTone,
      signals,
    },
  };
}
