/**
 * Computes Upper-Band Valuation, Listing-Day P/E Sensitivity (±5%, ±10%, ±15% from GMP),
 * and an algorithmic Apply / Neutral / Avoid Verdict.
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

  const upperBandPePre = upperBand && epsPre && epsPre > 0 ? Number((upperBand / epsPre).toFixed(2)) : vMetrics.pePre ?? null;
  const upperBandPePost = upperBand && epsPost && epsPost > 0 ? Number((upperBand / epsPost).toFixed(2)) : vMetrics.pePost ?? null;

  const gmpListingPrice = upperBand !== null ? Number((upperBand + avgGmp).toFixed(2)) : null;
  const gmpGainPct = upperBand && upperBand > 0 ? Number(((avgGmp / upperBand) * 100).toFixed(2)) : null;
  const listingPeBase = gmpListingPrice && effectiveEps && effectiveEps > 0 ? Number((gmpListingPrice / effectiveEps).toFixed(2)) : null;

  // ±5%, ±10%, ±15% sensitivity matrix around expected GMP listing price & GMP quote
  const offsets = [-0.15, -0.10, -0.05, 0, 0.05, 0.10, 0.15];
  const sensitivityMatrix = upperBand !== null
    ? offsets.map((delta) => {
        const pctLabel = delta === 0 ? 'Base (GMP)' : `${delta > 0 ? '+' : ''}${Math.round(delta * 100)}%`;
        const listingPriceScenario = Number((gmpListingPrice * (1 + delta)).toFixed(2));
        const gmpOnlyScenario = Number((upperBand + avgGmp * (1 + delta)).toFixed(2));

        const peOnListingVariance =
          effectiveEps && effectiveEps > 0 ? Number((listingPriceScenario / effectiveEps).toFixed(2)) : null;
        const peOnListingVariancePre =
          epsPre && epsPre > 0 ? Number((listingPriceScenario / epsPre).toFixed(2)) : null;
        const peOnGmpVariance =
          effectiveEps && effectiveEps > 0 ? Number((gmpOnlyScenario / effectiveEps).toFixed(2)) : null;

        const listingGainVsUpperPct =
          upperBand > 0 ? Number((((listingPriceScenario - upperBand) / upperBand) * 100).toFixed(2)) : null;

        return {
          scenario: pctLabel,
          deltaPct: Math.round(delta * 100),
          impliedListingPrice: listingPriceScenario,
          gmpOnlyAdjustedPrice: gmpOnlyScenario,
          listingGainVsUpperPct,
          pePostEps: peOnListingVariance,
          pePreEps: peOnListingVariancePre,
          peOnGmpShift: peOnGmpVariance,
        };
      })
    : [];

  // Score calculation (0-100) for Apply or Not recommendation
  const quotas = nseDetail?.bidding?.orderedQuotas || [];
  const qibTimes = quotas.find((q) => q.key === 'qib')?.timesSubscribed ?? 0;
  const hniTimes = quotas.find((q) => q.key === 'hni')?.timesSubscribed ?? 0;
  const retailTimes = quotas.find((q) => q.key === 'retail')?.timesSubscribed ?? 0;
  const anchor = igDetail?.anchorBook || {};
  const fireRating = igDetail?.fireRating ?? 0;

  let score = 40;
  const signals = [];

  if (qibTimes >= 5) {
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
    if (gmpGainPct >= 20) {
      score += 15;
      signals.push({ factor: 'Post-Dec-23 GMP Consensus', status: 'positive', detail: `Strong +${gmpGainPct}% expected listing premium (₹${avgGmp}/share)` });
    } else if (gmpGainPct >= 4) {
      score += 7;
      signals.push({ factor: 'Post-Dec-23 GMP Consensus', status: 'neutral', detail: `Modest +${gmpGainPct}% grey market premium (₹${avgGmp}/share)` });
    } else if (gmpGainPct > 0) {
      score += 2;
      signals.push({ factor: 'Post-Dec-23 GMP Consensus', status: 'neutral', detail: `Thin +${gmpGainPct}% GMP buffer (₹${avgGmp}/share)` });
    } else {
      score -= 12;
      signals.push({ factor: 'Post-Dec-23 GMP Consensus', status: 'negative', detail: 'Zero or flat GMP indicating limited near-term listing pop' });
    }
  }

  if (upperBandPePost && peerAvgPe) {
    if (upperBandPePost <= peerAvgPe * 0.9) {
      score += 10;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'positive', detail: `Post-issue P/E ${upperBandPePost}x vs Peer Avg ${peerAvgPe}x (attractive discount)` });
    } else if (upperBandPePost <= peerAvgPe * 1.15) {
      score += 4;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'neutral', detail: `Post-issue P/E ${upperBandPePost}x roughly in line with Peer Avg ${peerAvgPe}x` });
    } else {
      score -= 10;
      signals.push({ factor: 'DRHP Valuation vs Peers', status: 'negative', detail: `Expensive P/E (${upperBandPePost}x vs Peer Avg ${peerAvgPe}x)` });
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
    epsPre,
    epsPost,
    effectiveEps,
    marketCapCr,
    upperBandPePre,
    upperBandPePost,
    peerAvgPe,
    peers: vMetrics.peers || [],
    kpis: vMetrics.kpis || [],
    gmpListingPrice,
    gmpGainPct,
    listingPeBase,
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
