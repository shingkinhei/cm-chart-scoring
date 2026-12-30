/**
 * Deterministic circular-queue inference for CM會員共和榜 rotating chart fill-ins.
 *
 * Each week aims for a fixed total number of submitted charts (typically 20 =
 * 17 regular + 3 scheduled rotating charts). Rotating charts take turns in a
 * fixed circular order for the year. Whenever one or more regular charts or
 * scheduled rotating charts fail to submit (欠交), the next rotating chart(s)
 * in the circular queue step in to fill the missing slots (補上).
 *
 * Because the database stores `week_charts` (submitted / missing) without an
 * explicit `is_substitute` flag, this module reconstructs the year's circular
 * rotating order directly from the full year's `week_charts` + `chart_entries`
 * and walks week-by-week from week 1 to classify every submitted rotating
 * chart as either originally scheduled or a fill-in (補上).
 */

export type FillInWeekInput = {
  id: number;
  year: number;
  week: number;
};

export type FillInChartInput = {
  id: number;
  name: string;
  owner_name: string | null;
  kind: string;
};

export type FillInWeekChartInput = {
  week_id: number;
  chart_id: number;
  submitted: boolean;
};

export type FillInChartRef = {
  chartId: number;
  chartName: string;
  owner: string;
};

export type FillInWeekEvent = {
  weekId: number;
  year: number;
  week: number;
  missingRegular: FillInChartRef[];
  missingRotating: FillInChartRef[];
  unlistedSkipped: FillInChartRef[];
  scheduledRotating: (FillInChartRef & { submitted: boolean; unlistedSkip?: boolean })[];
  fillIns: FillInChartRef[];
};

export type RotatingFillInAnalysis = {
  baseSlots: number;
  targetTotalCharts: number;
  queue: FillInChartRef[];
  exactMatchWeeks: number;
  totalActiveWeeks: number;
  events: FillInWeekEvent[];
  /** Key: `${weekId}:${chartId}` for every rotating chart submission that was a fill-in. */
  fillInKeys: Set<string>;
  /** Key: chartId -> sorted week numbers where this chart filled in. */
  fillInWeeksByChart: Map<number, number[]>;
  /** Key: chartId -> count of weeks where this chart submitted on its own scheduled turn. */
  scheduledSubmittedByChart: Map<number, number>;
};

const ownerOf = (c: FillInChartInput) =>
  c.owner_name?.trim() ? c.owner_name.trim() : c.name;

const toRef = (c: FillInChartInput): FillInChartRef => ({
  chartId: c.id,
  chartName: c.name,
  owner: ownerOf(c),
});

export function inferRotatingFillIns(params: {
  weeksInYear: FillInWeekInput[];
  chartsInYear: FillInChartInput[];
  weekCharts: FillInWeekChartInput[];
  /** Optional `${weekId}:${chartId}` keys from chart_entries (entries prove submission). */
  submittedEntryKeys?: Set<string>;
}): RotatingFillInAnalysis {
  const { weeksInYear, chartsInYear, weekCharts, submittedEntryKeys } = params;
  const emptyResult: RotatingFillInAnalysis = {
    baseSlots: 3,
    targetTotalCharts: 20,
    queue: [],
    exactMatchWeeks: 0,
    totalActiveWeeks: 0,
    events: [],
    fillInKeys: new Set(),
    fillInWeeksByChart: new Map(),
    scheduledSubmittedByChart: new Map(),
  };

  const sortedWeeks = [...weeksInYear].sort((a, b) => a.week - b.week);
  const weekIdSet = new Set(sortedWeeks.map((w) => w.id));
  const chartById = new Map(chartsInYear.map((c) => [c.id, c]));

  const regularCharts = chartsInYear.filter((c) => c.kind !== "rotating");
  const rotatingChartsAll = chartsInYear.filter((c) => c.kind === "rotating");
  if (sortedWeeks.length === 0 || rotatingChartsAll.length === 0) {
    return emptyResult;
  }

  // Build per-week submitted & missing sets for regular and rotating charts.
  type WeekState = {
    week: FillInWeekInput;
    regSub: Set<number>;
    regMiss: Set<number>;
    rotSub: Set<number>;
    rotMiss: Set<number>;
  };

  const stateByWeekId = new Map<number, WeekState>();
  for (const w of sortedWeeks) {
    stateByWeekId.set(w.id, {
      week: w,
      regSub: new Set(),
      regMiss: new Set(),
      rotSub: new Set(),
      rotMiss: new Set(),
    });
  }

  for (const wc of weekCharts) {
    if (!weekIdSet.has(wc.week_id)) continue;
    const c = chartById.get(wc.chart_id);
    if (!c) continue;
    const st = stateByWeekId.get(wc.week_id)!;
    if (c.kind === "rotating") {
      if (wc.submitted) {
        st.rotSub.add(c.id);
        st.rotMiss.delete(c.id);
      } else if (!st.rotSub.has(c.id)) {
        st.rotMiss.add(c.id);
      }
    } else {
      if (wc.submitted) {
        st.regSub.add(c.id);
        st.regMiss.delete(c.id);
      } else if (!st.regSub.has(c.id)) {
        st.regMiss.add(c.id);
      }
    }
  }

  if (submittedEntryKeys) {
    for (const key of submittedEntryKeys) {
      const sep = key.indexOf(":");
      if (sep <= 0) continue;
      const weekId = Number(key.slice(0, sep));
      const chartId = Number(key.slice(sep + 1));
      const st = stateByWeekId.get(weekId);
      const c = chartById.get(chartId);
      if (!st || !c) continue;
      if (c.kind === "rotating") {
        st.rotSub.add(chartId);
        st.rotMiss.delete(chartId);
      } else {
        st.regSub.add(chartId);
        st.regMiss.delete(chartId);
      }
    }
  }

  // Only process weeks that actually have rotating submissions.
  const activeWeeks = sortedWeeks
    .map((w) => stateByWeekId.get(w.id)!)
    .filter((st) => st.rotSub.size > 0);
  if (activeWeeks.length === 0) return emptyResult;

  // Infer targetTotalCharts (mode of regSub + rotSub, normally 20) and baseSlots (normally 3).
  const totalFreq = new Map<number, number>();
  let maxRegSub = 0;
  let minRotWhenFullReg = Infinity;
  for (const st of activeWeeks) {
    const tot = st.regSub.size + st.rotSub.size;
    totalFreq.set(tot, (totalFreq.get(tot) ?? 0) + 1);
    if (st.regSub.size > maxRegSub) maxRegSub = st.regSub.size;
  }
  let targetTotalCharts = 20;
  let bestFreq = -1;
  for (const [tot, freq] of totalFreq) {
    if (freq > bestFreq || (freq === bestFreq && tot > targetTotalCharts)) {
      bestFreq = freq;
      targetTotalCharts = tot;
    }
  }
  for (const st of activeWeeks) {
    if (st.regSub.size === maxRegSub && st.rotSub.size < minRotWhenFullReg) {
      minRotWhenFullReg = st.rotSub.size;
    }
  }
  const baseSlots = Number.isFinite(minRotWhenFullReg) && minRotWhenFullReg >= 1
    ? minRotWhenFullReg
    : Math.max(1, targetTotalCharts - (maxRegSub || regularCharts.length));

  // Keep rotating charts that appear in at least one active week.
  const touchedChartIds = new Set<number>();
  for (const st of activeWeeks) {
    for (const id of st.rotSub) touchedChartIds.add(id);
    for (const id of st.rotMiss) touchedChartIds.add(id);
  }
  const rotCharts = rotatingChartsAll
    .filter((c) => touchedChartIds.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant") || a.id - b.id);
  const n = rotCharts.length;

  if (n <= baseSlots) {
    return {
      ...emptyResult,
      baseSlots,
      targetTotalCharts,
      queue: rotCharts.map(toRef),
      totalActiveWeeks: activeWeeks.length,
    };
  }

  // Map rotating charts to 0..n-1 for fast bitmask / array simulation.
  const idxById = new Map<number, number>();
  rotCharts.forEach((c, i) => idxById.set(c.id, i));

  // Prepare per-week bitmasks (supports up to 30 rotating charts via 32-bit int; fallback to Set if > 30).
  const useBitmask = n <= 30;
  const weekSubMasks = new Int32Array(activeWeeks.length);
  const weekMissMasks = new Int32Array(activeWeeks.length);
  const weekTouchedMasks = new Int32Array(activeWeeks.length);
  const weekNeeds = new Int32Array(activeWeeks.length);
  const weekSubSets: Set<number>[] = [];
  const weekMissSets: Set<number>[] = [];
  const weekTouchedSets: Set<number>[] = [];

  for (let wi = 0; wi < activeWeeks.length; wi++) {
    const st = activeWeeks[wi];
    const sSet = new Set<number>();
    const mSet = new Set<number>();
    let sMask = 0;
    let mMask = 0;
    for (const id of st.rotSub) {
      const idx = idxById.get(id);
      if (idx !== undefined) {
        sSet.add(idx);
        if (useBitmask) sMask |= 1 << idx;
      }
    }
    for (const id of st.rotMiss) {
      const idx = idxById.get(id);
      if (idx !== undefined) {
        mSet.add(idx);
        if (useBitmask) mMask |= 1 << idx;
      }
    }
    weekSubSets.push(sSet);
    weekMissSets.push(mSet);
    weekTouchedSets.push(new Set([...sSet, ...mSet]));
    weekSubMasks[wi] = sMask;
    weekMissMasks[wi] = mMask;
    weekTouchedMasks[wi] = sMask | mMask;
    weekNeeds[wi] = sSet.size;
  }

  // Pairwise co-occurrence and week-to-week transition matrices for initial greedy tours.
  const co: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const nxt: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let wi = 0; wi < activeWeeks.length; wi++) {
    const t = [...weekTouchedSets[wi]];
    const k = t.length;
    if (k >= 2 && k <= 5) {
      const wt = 1 / (k * (k - 1));
      for (const a of t) {
        for (const b of t) {
          if (a !== b) co[a][b] += wt;
        }
      }
    }
    if (wi + 1 < activeWeeks.length) {
      const t1 = weekTouchedSets[wi];
      const t2 = weekTouchedSets[wi + 1];
      const only1 = [...t1].filter((x) => !t2.has(x));
      const only2 = [...t2].filter((x) => !t1.has(x));
      if (only1.length > 0 && only2.length > 0) {
        const wt = 1 / (only1.length * only2.length);
        for (const a of only1) {
          for (const b of only2) nxt[a][b] += wt;
        }
      }
    }
  }

  const popcount = (x: number): number => {
    let c = 0;
    let v = x;
    while (v !== 0) {
      v &= v - 1;
      c++;
    }
    return c;
  };

  const evalOrder = (order: number[]): { score: number; startPos: number } => {
    const posOf = new Int32Array(n);
    for (let i = 0; i < n; i++) posOf[order[i]] = i;

    // Candidate starts for week 0: positions in `order` of charts touched in week 0.
    const candStarts: number[] = [];
    for (const cIdx of weekTouchedSets[0]) candStarts.push(posOf[cIdx]);
    if (candStarts.length === 0) candStarts.push(0);

    let bestScore = -Infinity;
    let bestStart = candStarts[0];

    for (const st0 of candStarts) {
      let ptr = st0;
      let exactWeeks = 0;
      let totalExtras = 0;
      let totalSkips = 0;
      let missAtEnd = 0;

      for (let wi = 0; wi < activeWeeks.length; wi++) {
        const need = weekNeeds[wi];
        let cur = ptr;
        let walkedSub = 0;
        let skips = 0;
        let lastWasMiss = false;
        let steps = 0;

        if (useBitmask) {
          const sMask = weekSubMasks[wi];
          const mMask = weekMissMasks[wi];
          const tMask = weekTouchedMasks[wi];
          let seenMask = 0;
          while (walkedSub < need && steps < n) {
            const bit = 1 << order[cur];
            seenMask |= bit;
            if ((sMask & bit) !== 0) {
              walkedSub++;
              lastWasMiss = false;
            } else if ((mMask & bit) !== 0) {
              lastWasMiss = true;
            } else {
              skips++;
            }
            cur++;
            if (cur === n) cur = 0;
            steps++;
          }
          const extras = popcount(tMask & ~seenMask);
          if (skips === 0 && extras === 0 && !lastWasMiss) exactWeeks++;
          totalExtras += extras;
          totalSkips += skips;
          if (lastWasMiss) missAtEnd++;
        } else {
          const sSet = weekSubSets[wi];
          const mSet = weekMissSets[wi];
          const tSet = weekTouchedSets[wi];
          const seen = new Set<number>();
          while (walkedSub < need && steps < n) {
            const cIdx = order[cur];
            seen.add(cIdx);
            if (sSet.has(cIdx)) {
              walkedSub++;
              lastWasMiss = false;
            } else if (mSet.has(cIdx)) {
              lastWasMiss = true;
            } else {
              skips++;
            }
            cur++;
            if (cur === n) cur = 0;
            steps++;
          }
          let extras = 0;
          for (const x of tSet) if (!seen.has(x)) extras++;
          if (skips === 0 && extras === 0 && !lastWasMiss) exactWeeks++;
          totalExtras += extras;
          totalSkips += skips;
          if (lastWasMiss) missAtEnd++;
        }

        ptr = cur;
      }

      const score = exactWeeks * 1000 - totalExtras * 500 - totalSkips * 50 - missAtEnd * 200;
      if (score > bestScore) {
        bestScore = score;
        bestStart = st0;
      }
    }

    return { score: bestScore, startPos: bestStart };
  };

  // Deterministic multi-start greedy tour + local search (swap, 2-opt, relocate).
  let bestGlobalScore = -Infinity;
  let bestGlobalOrder = Array.from({ length: n }, (_, i) => i);

  for (let seed = 0; seed < n; seed++) {
    const tour = [seed];
    const used = new Uint8Array(n);
    used[seed] = 1;
    while (tour.length < n) {
      const last = tour[tour.length - 1];
      let bestNext = -1;
      let bestVal = -Infinity;
      for (let c = 0; c < n; c++) {
        if (used[c]) continue;
        const val = co[last][c] + 0.3 * nxt[last][c];
        if (val > bestVal) {
          bestVal = val;
          bestNext = c;
        }
      }
      tour.push(bestNext);
      used[bestNext] = 1;
    }

    for (const init of [tour, [...tour].reverse()]) {
      let cur = [...init];
      let curScore = evalOrder(cur).score;
      let improved = true;
      let passes = 0;
      while (improved && passes < 25) {
        improved = false;
        passes++;
        // 1. Pairwise swaps
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const tmp = cur[i];
            cur[i] = cur[j];
            cur[j] = tmp;
            const sc = evalOrder(cur).score;
            if (sc > curScore) {
              curScore = sc;
              improved = true;
            } else {
              cur[j] = cur[i];
              cur[i] = tmp;
            }
          }
        }
        // 2. 2-opt segment reversals
        for (let i = 0; i < n; i++) {
          for (let j = i + 2; j <= n; j++) {
            const cand = [
              ...cur.slice(0, i),
              ...cur.slice(i, j).reverse(),
              ...cur.slice(j),
            ];
            const sc = evalOrder(cand).score;
            if (sc > curScore) {
              cur = cand;
              curScore = sc;
              improved = true;
            }
          }
        }
        // 3. Single-element relocations
        outerReloc: for (let i = 0; i < n; i++) {
          const elem = cur[i];
          const without = [...cur.slice(0, i), ...cur.slice(i + 1)];
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const cand = [...without.slice(0, j), elem, ...without.slice(j)];
            const sc = evalOrder(cand).score;
            if (sc > curScore) {
              cur = cand;
              curScore = sc;
              improved = true;
              break outerReloc;
            }
          }
        }
      }

      if (curScore > bestGlobalScore) {
        bestGlobalScore = curScore;
        bestGlobalOrder = cur;
      }
    }
  }

  // Rotate bestGlobalOrder so index 0 is week 0's start.
  const { startPos } = evalOrder(bestGlobalOrder);
  const finalOrder = [
    ...bestGlobalOrder.slice(startPos),
    ...bestGlobalOrder.slice(0, startPos),
  ];
  const queue = finalOrder.map((idx) => toRef(rotCharts[idx]));

  // Final deterministic walk to extract fill-ins and week-by-week events.
  let ptr = 0;
  let exactMatchWeeks = 0;
  const events: FillInWeekEvent[] = [];
  const fillInKeys = new Set<string>();
  const fillInWeeksByChart = new Map<number, number[]>();
  const scheduledSubmittedByChart = new Map<number, number>();

  for (let wi = 0; wi < activeWeeks.length; wi++) {
    const st = activeWeeks[wi];
    const need = weekNeeds[wi];
    const sSet = weekSubSets[wi];
    const mSet = weekMissSets[wi];
    const tSet = weekTouchedSets[wi];

    const scheduledIndices = new Set<number>();
    const scheduledOrder: number[] = [];
    for (let j = 0; j < Math.min(baseSlots, n); j++) {
      const cIdx = finalOrder[(ptr + j) % n];
      scheduledIndices.add(cIdx);
      scheduledOrder.push(cIdx);
    }

    let cur = ptr;
    let walkedSub = 0;
    let steps = 0;
    const seen = new Set<number>();
    const fillIns: FillInChartRef[] = [];
    const unlistedSkipped: FillInChartRef[] = [];

    while (walkedSub < need && steps < n) {
      const cIdx = finalOrder[cur];
      const chart = rotCharts[cIdx];
      seen.add(cIdx);
      if (sSet.has(cIdx)) {
        walkedSub++;
        if (scheduledIndices.has(cIdx)) {
          scheduledSubmittedByChart.set(
            chart.id,
            (scheduledSubmittedByChart.get(chart.id) ?? 0) + 1,
          );
        } else {
          fillIns.push(toRef(chart));
          fillInKeys.add(`${st.week.id}:${chart.id}`);
          const arr = fillInWeeksByChart.get(chart.id) ?? [];
          arr.push(st.week.week);
          fillInWeeksByChart.set(chart.id, arr);
        }
      } else if (!mSet.has(cIdx)) {
        unlistedSkipped.push(toRef(chart));
      }
      cur = (cur + 1) % n;
      steps++;
    }

    let extras = 0;
    for (const x of tSet) if (!seen.has(x)) extras++;
    if (extras === 0 && unlistedSkipped.length === 0) exactMatchWeeks++;

    const missingRegular = [...st.regMiss]
      .map((id) => chartById.get(id))
      .filter((c): c is FillInChartInput => Boolean(c))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
      .map(toRef);

    const missingRotating = [...st.rotMiss]
      .map((id) => chartById.get(id))
      .filter((c): c is FillInChartInput => Boolean(c))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
      .map(toRef);

    const scheduledRotating = scheduledOrder.map((cIdx) => {
      const chart = rotCharts[cIdx];
      const submitted = sSet.has(cIdx);
      const unlistedSkip = !submitted && !mSet.has(cIdx);
      return { ...toRef(chart), submitted, ...(unlistedSkip ? { unlistedSkip: true } : {}) };
    });

    if (fillIns.length > 0 || missingRegular.length > 0 || missingRotating.length > 0) {
      events.push({
        weekId: st.week.id,
        year: st.week.year,
        week: st.week.week,
        missingRegular,
        missingRotating,
        unlistedSkipped,
        scheduledRotating,
        fillIns,
      });
    }

    ptr = cur;
  }

  return {
    baseSlots,
    targetTotalCharts,
    queue,
    exactMatchWeeks,
    totalActiveWeeks: activeWeeks.length,
    events,
    fillInKeys,
    fillInWeeksByChart,
    scheduledSubmittedByChart,
  };
}
