'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const E = require(path.join(__dirname, '..', 'assets', 'js', 'engine.js'));

const near = (actual, expected, tolerance = 1, label = '') => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label} expected ${expected} (±${tolerance}), got ${actual}`
  );
};

/* ------------------------------------------------------------ tax building blocks */

test('종합소득 기본세율표: 국세청 2026년 귀속 8개 구간', () => {
  assert.equal(E.TAX_BRACKETS.length, 8);
  assert.equal(E.progressiveTax(0), 0);
  assert.equal(E.progressiveTax(10000000), 600000); // 6%
  assert.equal(E.progressiveTax(14000000), 840000); // 6% 구간 끝
  assert.equal(E.progressiveTax(20000000), 1740000); // 84만 + 600만×15%
  assert.equal(E.progressiveTax(30000000), 3240000); // 84만 + 1,600만×15%
  assert.equal(E.progressiveTax(50000000), 6240000);
  assert.equal(E.progressiveTax(88000000), 15360000);
  assert.equal(E.progressiveTax(150000000), 37060000);
  assert.equal(E.progressiveTax(300000000), 94060000);
  assert.equal(E.progressiveTax(500000000), 174060000);
  assert.equal(E.progressiveTax(1000000000), 384060000);
  assert.equal(E.progressiveTax(2000000000), 834060000); // 과세표준 20억 × 45% − 6,594만
});

test('근로소득공제: 구간별 공제액과 2,000만 원 한도', () => {
  assert.equal(E.earnedIncomeDeduction(0), 0);
  assert.equal(E.earnedIncomeDeduction(4000000), 2800000); // 70%
  assert.equal(E.earnedIncomeDeduction(10000000), 5500000); // 350만 + 500만×40%
  assert.equal(E.earnedIncomeDeduction(30000000), 9750000); // 750만 + 1,500만×15%
  assert.equal(E.earnedIncomeDeduction(50000000), 12250000); // 1,200만 + 500만×5%
  assert.equal(E.earnedIncomeDeduction(80000000), 13750000);
  assert.equal(E.earnedIncomeDeduction(120000000), 15150000);
  assert.equal(E.earnedIncomeDeduction(500000000), 20000000); // 한도 2,000만
  assert.equal(E.earnedIncomeDeduction(1e12), 20000000);
});

test('근로소득세액공제: 55%·30%와 총급여별 한도', () => {
  assert.equal(E.earnedTaxCreditLimit(30000000), 740000);
  assert.equal(E.earnedTaxCreditLimit(33000000), 740000);
  assert.equal(E.earnedTaxCreditLimit(43000000), 660000);
  assert.equal(E.earnedTaxCreditLimit(50000000), 660000);
  assert.equal(E.earnedTaxCreditLimit(70000000), 660000);
  assert.equal(E.earnedTaxCreditLimit(80000000), 500000);
  assert.equal(E.earnedTaxCreditLimit(120000000), 500000);
  assert.equal(E.earnedTaxCreditLimit(130000000), 200000); // 50만 − 1,000만×1/2 → 하한 20만
  assert.equal(E.earnedTaxCreditLimit(200000000), 200000);

  near(E.earnedTaxCredit(1000000, 30000000), 550000); // 55%
  near(E.earnedTaxCredit(2000000, 30000000), 740000); // 계산액 92.5만 → 한도 74만
  near(E.earnedTaxCredit(2000000, 50000000), 660000); // 한도 66만
  near(E.earnedTaxCredit(5000000, 80000000), 500000); // 한도 50만
  assert.equal(E.earnedTaxCredit(0, 30000000), 0);
});

/* ------------------------------------------------------------- net salary */

test('실수령액 간이 추정: 세전 3,000만 원', () => {
  const n = E.estimateNet(30000000);
  assert.equal(n.deductions.pensionMonthly, 118750);
  assert.equal(n.deductions.healthMonthly, 89870);
  assert.equal(n.deductions.ltcMonthly, 11800);
  assert.equal(n.deductions.employmentMonthly, 22500);
  assert.equal(n.deductions.insuranceMonthly, 242920);
  assert.equal(n.deductions.insuranceAnnual, 2915040);
  assert.equal(n.earnedIncomeDeduction, 9750000);
  assert.equal(n.taxBase, 17325000); // 근로소득금액 − 연금보험료공제 1,425,000 − 기본공제 1,500,000
  near(n.calculatedTax, 1338750, 1);
  near(n.earnedCredit, 726625, 1);
  near(n.determinedTax, 482125, 1);
  near(n.localTax, 48212, 1);
  near(n.totalIncomeTax, 530337, 1);
  near(n.netAnnual, 26554623, 1);
  near(n.netMonthly, 2212885.25, 0.5);
  // 이 구간은 표준세액공제(13만 원)가 유리해 특별소득공제를 쓰지 않는다.
  assert.equal(n.deductionMode, 'standard');
  assert.equal(n.standardCredit, 130000);
  assert.equal(n.specialDeduction, 0);
});

test('실수령액 간이 추정: 세전 3,600만 원 (특별소득공제 택일, 요율 표 교차 확인)', () => {
  const n = E.estimateNet(36000000);
  // 월 보수 300만 원: 국민연금 142,500 + 건강보험 107,850 + 장기요양 14,170 + 고용보험 27,000 = 291,520
  assert.equal(n.deductions.pensionMonthly, 142500);
  assert.equal(n.deductions.healthMonthly, 107850);
  assert.equal(n.deductions.ltcMonthly, 14170);
  assert.equal(n.deductions.employmentMonthly, 27000);
  assert.equal(n.deductions.insuranceMonthly, 291520);
  assert.equal(n.earnedIncomeDeduction, 10650000);
  // 특별소득공제(건강·장기요양·고용보험료 연간) = 149,020 × 12 = 1,788,240
  assert.equal(n.specialDeduction, 1788240);
  assert.equal(n.deductionMode, 'special');
  // 과세표준 = 근로소득금액 25,350,000 − 기본공제 1,500,000 − 연금보험료공제 1,710,000 − 특별소득공제 1,788,240
  assert.equal(n.taxBase, 20351760);
  near(n.calculatedTax, 1792764, 1);
  assert.equal(n.earnedCredit, 716000); // 74만 − (3,600만−3,300만)×0.8%
  assert.equal(n.standardCredit, 0);
  near(n.determinedTax, 1076764, 1);
  near(n.localTax, 107676, 1);
  near(n.totalIncomeTax, 1184440, 1);
  near(n.netAnnual, 31317320, 1);
  near(n.netMonthly, 2609776.67, 0.5);
  assert.ok(n.effectiveDeductionRate > 0.12 && n.effectiveDeductionRate < 0.14);
});

test('실수령액 간이 추정: 세전 2,400만 원은 표준세액공제(13만 원)가 유리하다', () => {
  const n = E.estimateNet(24000000);
  assert.equal(n.deductions.pensionMonthly, 95000);
  assert.equal(n.deductions.healthMonthly, 71900);
  assert.equal(n.deductions.ltcMonthly, 9440);
  assert.equal(n.deductions.employmentMonthly, 18000);
  assert.equal(n.deductionMode, 'standard');
  assert.equal(n.specialDeduction, 0);
  assert.equal(n.taxBase, 12510000);
  near(n.calculatedTax, 750600, 1);
  near(n.earnedCredit, 412830, 1);
  assert.equal(n.standardCredit, 130000);
  near(n.determinedTax, 207770, 1);
  near(n.localTax, 20777, 1);
  near(n.totalIncomeTax, 228547, 1);
  near(n.netAnnual, 21439373, 1);
  near(n.netMonthly, 1786614.42, 0.5);
});

test('특별소득공제 vs 표준세액공제: 모든 구간에서 결정세액이 작은 쪽을 고른다', () => {
  const R = E.RATES_2026;
  const branch = (gross, useSpecial) => {
    const n = E.estimateNet(gross);
    const pensionAnnual = n.deductions.pensionAnnual;
    const specialAnnual = (n.deductions.healthMonthly + n.deductions.ltcMonthly + n.deductions.employmentMonthly) * 12;
    const deductions = Math.min(n.laborIncome, R.basicDeduction + pensionAnnual + (useSpecial ? specialAnnual : 0));
    const taxBase = Math.max(0, Math.floor(n.laborIncome - deductions));
    const calculatedTax = E.progressiveTax(taxBase);
    const earnedCredit = Math.floor(E.earnedTaxCredit(calculatedTax, gross) + 1e-6);
    const after = Math.max(0, calculatedTax - earnedCredit);
    const standardCredit = useSpecial ? 0 : Math.min(R.standardTaxCredit, after);
    return Math.max(0, after - standardCredit);
  };
  const expectedModes = {
    20000000: 'standard',
    24000000: 'standard',
    26000000: 'standard',
    30000000: 'standard',
    36000000: 'special',
    41000000: 'special',
    50000000: 'special',
    55000000: 'special',
    70000000: 'special',
    100000000: 'special',
    300000000: 'special'
  };
  for (const [gross, mode] of Object.entries(expectedModes)) {
    const g = Number(gross);
    const n = E.estimateNet(g);
    const specialTax = branch(g, true);
    const standardTax = branch(g, false);
    assert.equal(n.deductionMode, specialTax <= standardTax ? 'special' : 'standard', `gross ${g}`);
    assert.equal(n.deductionMode, mode, `gross ${g} mode`);
    assert.equal(n.determinedTax, Math.min(specialTax, standardTax), `gross ${g} tax`);
    if (mode === 'special') {
      assert.equal(n.standardCredit, 0, `gross ${g} standardCredit`);
      assert.equal(n.specialDeduction, (n.deductions.healthMonthly + n.deductions.ltcMonthly + n.deductions.employmentMonthly) * 12, `gross ${g} specialDeduction`);
    } else {
      assert.equal(n.specialDeduction, 0, `gross ${g} specialDeduction`);
      assert.ok(n.standardCredit > 0 && n.standardCredit <= 130000, `gross ${g} standardCredit`);
    }
  }
});

test('월 보수 300만·200만 원(2,000만·2,400만·3,600만) 결과가 MCP 2026 값과 월 절사 오차 안에서 일치', () => {
  // korea_net_salary v0.8.16 (basis_year 2026, tax_free_meal 0): 300만 → 2,609,780 / 200만 → 1,786,620
  near(E.estimateNet(36000000).netMonthly, 2609780, 4);
  near(E.estimateNet(24000000).netMonthly, 1786620, 6);
});

test('실수령액 간이 추정: 세전 5,000만 원', () => {
  const n = E.estimateNet(50000000);
  assert.equal(n.deductions.pensionMonthly, 197880); // 기준소득월액 4,166,000원 × 4.75% → 10원 미만 절사
  assert.equal(n.deductions.healthMonthly, 149790);
  assert.equal(n.deductions.ltcMonthly, 19680);
  assert.equal(n.deductions.employmentMonthly, 37500);
  assert.equal(n.earnedIncomeDeduction, 12250000);
  assert.equal(n.deductionMode, 'special');
  assert.equal(n.specialDeduction, 2483640);
  assert.equal(n.taxBase, 31391800);
  near(n.calculatedTax, 3448770, 1);
  assert.equal(n.earnedCredit, 660000);
  assert.equal(n.standardCredit, 0);
  near(n.determinedTax, 2788770, 1);
  near(n.localTax, 278877, 1);
  near(n.totalIncomeTax, 3067647, 1);
  near(n.netAnnual, 42074153, 1);
  near(n.netMonthly, 3506179.42, 0.5);
});

test('4대보험 상한: 국민연금 기준소득월액 659만 원, 건강보험료 월 4,591,740원', () => {
  const high = E.estimateNet(2000000000); // 세전 20억 (월 1억 6,667만 원)
  assert.equal(high.deductions.pensionMonthly, Math.floor(6590000 * 0.0475 / 10 + 1e-9) * 10); // 313,020
  assert.equal(high.deductions.pensionMonthly, 313020);
  assert.equal(high.deductions.healthMonthly, 4591740);
  assert.ok(high.deductions.ltcMonthly > 0);
  assert.ok(high.netAnnual > high.gross * 0.5 && high.netAnnual < high.gross);
  assert.ok(Number.isFinite(high.netAnnual));
});

test('4대보험 하한: 아주 낮은 연봉도 기준소득월액 하한 41만 원으로 계산된다', () => {
  const n = E.estimateNet(3600000); // 월 30만 원
  assert.equal(n.deductions.pensionMonthly, Math.floor(410000 * 0.0475 / 10 + 1e-9) * 10);
  assert.ok(n.netAnnual >= 0 && Number.isFinite(n.netAnnual));
  assert.ok(n.taxBase === 0);
  assert.equal(n.calculatedTax, 0);
});

test('경계값: 0·음수·문자열·NaN은 안전하게 0으로 처리', () => {
  for (const bad of [0, -1, -5000000, 'abc', null, undefined, NaN, Infinity]) {
    const n = E.estimateNet(bad);
    assert.equal(n.gross, 0);
    assert.equal(n.netAnnual, 0);
    assert.equal(n.netMonthly, 0);
    assert.equal(n.deductions.insuranceAnnual, 0);
    assert.equal(n.effectiveDeductionRate, 0);
    assert.equal(n.specialDeduction, 0);
    assert.equal(n.deductionMode, 'standard');
  }
  assert.equal(E.estimateNet('36000000').netAnnual, E.estimateNet(36000000).netAnnual);
});

test('큰 숫자(연봉 100억 원)에서도 NaN 없이 유한한 값', () => {
  const n = E.estimateNet(10000000000);
  assert.ok(Number.isFinite(n.netAnnual));
  assert.ok(n.netAnnual > 0 && n.netAnnual < n.gross);
  assert.ok(n.taxBase > 0);
  assert.ok(n.effectiveDeductionRate > 0.4 && n.effectiveDeductionRate < 0.6);
  // 세율 최고 구간 45% 적용 확인
  assert.ok(n.calculatedTax > n.taxBase * 0.44);
});

test('실수령액은 연봉에 대해 단조 증가한다', () => {
  let prev = -1;
  for (let g = 0; g <= 300000000; g += 5000000) {
    const net = E.estimateNet(g).netAnnual;
    assert.ok(net >= prev, `gross ${g}: ${net} < ${prev}`);
    prev = net;
  }
});

test('월 실수령액 → 세전 연봉 역산', () => {
  assert.equal(E.grossFromNetMonthly(0), 0);
  assert.equal(E.grossFromNetMonthly(-100), 0);
  for (const target of [1500000, 2000000, 2212900, 2597100, 3000000, 5000000, 8000000]) {
    const gross = E.grossFromNetMonthly(target);
    assert.equal(gross % 10000, 0);
    near(E.estimateNet(gross).netMonthly, target, 3000, `inverse ${target}`);
  }
  const g = E.grossFromNetMonthly(2212900);
  assert.equal(g, 30000000);
});

/* ----------------------------------------------------------- labor rates */

test('시급·초급·일급 환산 (세전 3,600만 원, 주 40시간)', () => {
  const lr = E.laborRates(36000000, 40);
  const netAnnual = E.estimateNet(36000000).netAnnual;
  near(lr.perSecond, netAnnual / (40 * 52 * 3600), 1e-9);
  near(lr.perMinute, lr.perSecond * 60, 1e-9);
  near(lr.perHour, lr.perSecond * 3600, 1e-9);
  near(lr.perWorkday, lr.perHour * 8, 1e-9);
  assert.equal(lr.workdayHours, 8);
  assert.equal(lr.annualWorkHours, 2080);
  near(lr.perSecond, 4.1823, 0.01);
  near(lr.perHour, 15056.40, 1);
  near(lr.perWorkday, 120451.23, 1);
  near(lr.monthlyNet, E.estimateNet(36000000).netMonthly, 1e-9);
});

test('주당 근무시간 조정: 시간이 적을수록 초급이 커지고, 0시간이면 0', () => {
  const full = E.laborRates(36000000, 40);
  const half = E.laborRates(36000000, 20);
  near(half.perSecond, full.perSecond * 2, 1e-9);
  assert.equal(half.workdayHours, 4);
  const zero = E.laborRates(36000000, 0);
  assert.equal(zero.perSecond, 0);
  assert.equal(zero.perHour, 0);
  assert.equal(zero.perWorkday, 0);
  assert.ok(Number.isFinite(zero.perSecond));
  const negative = E.laborRates(36000000, -10);
  assert.equal(negative.perSecond, 0);
  const over = E.laborRates(36000000, 1000);
  assert.equal(over.weeklyHours, 168);
});

test('금액 → 근무 초 환산과 경계값', () => {
  const lr = E.laborRates(36000000, 40);
  near(E.secondsForAmount(5500, lr.perSecond), 5500 / lr.perSecond, 1e-9);
  near(E.secondsForAmount(5500, lr.perSecond), 1315.06, 0.1);
  assert.equal(E.secondsForAmount(0, lr.perSecond), 0);
  assert.equal(E.secondsForAmount(-500, lr.perSecond), 0);
  assert.equal(E.secondsForAmount(5500, 0), 0);
  assert.equal(E.secondsForAmount(5500, -1), 0);
  assert.ok(Number.isFinite(E.secondsForAmount(1e15, lr.perSecond)));
});

test('시간 포맷: 초·분·시간·근무일 조합', () => {
  assert.equal(E.formatDuration(0).primary, '0초');
  assert.equal(E.formatDuration(-5).primary, '0초');
  assert.equal(E.formatDuration(0.4).primary, '1초 미만');
  assert.equal(E.formatDuration(38).primary, '38초');
  assert.equal(E.formatDuration(120).primary, '2분');
  assert.equal(E.formatDuration(572).primary, '9분 32초');
  assert.equal(E.formatDuration(8040).primary, '2시간 14분');
  assert.equal(E.formatDuration(28800).primary, '1일');
  assert.equal(E.formatDuration(28800 + 4 * 3600).primary, '1일 4시간');
  assert.equal(E.formatDuration(2 * 28800 + 3600).primary, '2일 1시간');
  // 주 20시간 → 1일 = 4시간
  assert.equal(E.formatDuration(4 * 3600, 4).primary, '1일');
  assert.equal(E.formatDuration(5 * 3600, 4).primary, '1일 1시간');
  // 큰 값도 NaN 없이
  const huge = E.formatDuration(1e12, 8);
  assert.ok(/^[\d,]+일/.test(huge.primary), huge.primary);
  assert.ok(Number.isFinite(huge.hoursDecimal));
  // 잘못된 workdayHours는 8로 보정
  assert.equal(E.formatDuration(28800, 0).primary, '1일');
  assert.equal(E.formatDuration(28800, NaN).primary, '1일');
});

/* -------------------------------------------------------------- compound */

test('복리 계산: 0%는 원금과 같고, 5,500원·5%·5년/10년 값', () => {
  const zero = E.futureValue(5500, 0, 5);
  assert.equal(zero.futureValue, zero.principal);
  assert.equal(zero.principal, 5500 * 365 * 5);
  assert.equal(zero.growth, 0);

  const fv5 = E.futureValue(5500, 5, 5);
  near(fv5.principal, 10037500, 1e-6);
  near(fv5.futureValue, 11376850.94, 1);
  near(fv5.growth, 1339350.94, 1);
  assert.equal(fv5.months, 60);

  const fv10 = E.futureValue(5500, 5, 10);
  near(fv10.principal, 20075000, 1e-6);
  near(fv10.futureValue, 25977431.33, 1);
  near(fv10.growth, 5902431.33, 1);
  assert.ok(fv10.futureValue > fv5.futureValue * 2);
  assert.ok(fv10.growth > fv5.growth);
});

test('복리 계산: 경계값 (0원, 0년, 큰 금액, 수익률 범위)', () => {
  assert.equal(E.futureValue(0, 5, 5).futureValue, 0);
  assert.equal(E.futureValue(5500, 5, 0).futureValue, 0);
  const huge = E.futureValue(1e12, 10, 40);
  assert.ok(Number.isFinite(huge.futureValue));
  assert.ok(huge.futureValue > huge.principal);
  const high = E.futureValue(5500, 100, 5);
  assert.ok(Number.isFinite(high.futureValue));
  const a = E.futureValue(5500, 3, 5).futureValue;
  const b = E.futureValue(5500, 7, 5).futureValue;
  assert.ok(b > a);
  const neg = E.futureValue(5500, -5, 5);
  assert.ok(neg.futureValue >= neg.principal);
});

test('연도별 시리즈: 10개, 10년 값이 futureValue와 일치', () => {
  const series = E.habitSeries(5500, 5, 10);
  assert.equal(series.length, 10);
  assert.equal(series[0].year, 1);
  assert.equal(series[9].year, 10);
  near(series[9].futureValue, E.futureValue(5500, 5, 10).futureValue, 1e-6);
  for (let i = 1; i < series.length; i++) {
    assert.ok(series[i].futureValue > series[i - 1].futureValue);
    assert.ok(series[i].principal > series[i - 1].principal);
  }
  assert.equal(E.habitSeries(5500, 5, 0).length, 1);
});

test('자유일수: 불려진 돈 ÷ 하루 생활비', () => {
  const netMonthly = E.estimateNet(36000000).netMonthly;
  const fv5 = E.futureValue(5500, 5, 5).futureValue;
  const days = E.freeDays(fv5, netMonthly);
  near(days, fv5 / ((netMonthly * 12) / 365), 1e-9);
  near(days, 132.60, 0.05);
  assert.equal(E.freeDays(fv5, 0), 0);
  assert.equal(E.freeDays(0, netMonthly), 0);
  const days10 = E.freeDays(E.futureValue(5500, 5, 10).futureValue, netMonthly);
  near(days10, 302.76, 0.1);
});

/* --------------------------------------------------------------- raise */

test('연봉 +500만 원 인상: 세전 3,600만 → 4,100만 원', () => {
  const rc = E.raiseComparison(36000000, 5000000);
  assert.equal(rc.grossAfter, 41000000);
  assert.equal(rc.nominalAnnual, 5000000);
  near(rc.nominalMonthly, 416666.67, 0.01);

  const before = E.estimateNet(36000000);
  const after = E.estimateNet(41000000);
  near(rc.netAnnualIncrease, after.netAnnual - before.netAnnual, 1e-6);
  near(rc.netMonthlyIncrease, rc.netAnnualIncrease / 12, 1e-6);
  near(rc.netDailyIncrease, rc.netAnnualIncrease / 365, 1e-6);

  near(rc.netAnnualIncrease, 3849541, 2);
  near(rc.netMonthlyIncrease, 320795.08, 0.1);
  near(rc.netDailyIncrease, 10546.69, 0.1);
  near(rc.retainedPct, 76.99, 0.02);
  near(rc.insuranceIncrease, 485280, 2);
  near(rc.taxIncrease, 665179, 2);
  assert.equal(rc.before.deductionMode, 'special');
  assert.equal(rc.after.deductionMode, 'special');
  near(rc.before.netMonthly + rc.netMonthlyIncrease, rc.after.netMonthly, 1e-6);
  assert.ok(rc.netAnnualIncrease > 0 && rc.netAnnualIncrease < rc.nominalAnnual);
});

test('연봉 인상 비교: 경계값 (0원, 인상 0원, 큰 금액)', () => {
  const zero = E.raiseComparison(0, 5000000);
  assert.equal(zero.grossBefore, 0);
  assert.equal(zero.grossAfter, 5000000);
  near(zero.netAnnualIncrease, E.estimateNet(5000000).netAnnual, 1e-6);
  assert.ok(Number.isFinite(zero.retainedPct));

  const none = E.raiseComparison(36000000, 0);
  assert.equal(none.netAnnualIncrease, 0);
  assert.equal(none.netMonthlyIncrease, 0);
  assert.equal(none.netDailyIncrease, 0);
  assert.equal(none.retainedPct, 0);

  const big = E.raiseComparison(100000000, 5000000);
  assert.ok(Number.isFinite(big.netAnnualIncrease));
  assert.ok(big.netAnnualIncrease > 0 && big.retainedPct < 80);
});

test('인상 후 세후 체감은 명목 인상보다 작고, 고연봉일수록 실체감률이 낮아진다', () => {
  const low = E.raiseComparison(24000000, 5000000);
  const mid = E.raiseComparison(36000000, 5000000);
  const high = E.raiseComparison(100000000, 5000000);
  assert.ok(low.netAnnualIncrease < 5000000);
  assert.ok(mid.retainedPct < low.retainedPct);
  assert.ok(high.retainedPct < mid.retainedPct);
});

/* -------------------------------------------------------------- formats */

test('숫자·금액 포맷', () => {
  assert.equal(E.formatInt(0), '0');
  assert.equal(E.formatInt(1234567), '1,234,567');
  assert.equal(E.formatInt(1234567.6), '1,234,568');
  assert.equal(E.formatInt(-1234), '-1,234');
  assert.equal(E.formatInt(NaN), '0');
  assert.equal(E.formatWon(1234567), '₩1,234,567');
  assert.equal(E.formatWon(-50), '₩0');
  assert.equal(E.formatWonDecimals(4.2014), '₩4.20');
  assert.equal(E.formatWonDecimals(1234.5, 1), '₩1,234.5');
  assert.equal(E.formatManwon(0), '0원');
  assert.equal(E.formatManwon(5500), '5,500원');
  assert.equal(E.formatManwon(11376850), '1,138만 원');
  assert.equal(E.formatManwon(150000000), '1억 5,000만 원');
  assert.equal(E.formatManwon(100000000), '1억 원');
  // 9,999만 원 반올림이 '10,000만 원'이 되지 않고 '1억 원'으로 올라간다.
  assert.equal(E.formatManwon(99999999), '1억 원');
  assert.equal(E.formatManwon(99990000), '9,999만 원');
  assert.equal(E.formatManwon(123456789012), '1,234억 5,678만 원');
  assert.equal(E.formatManwon(1e12), '1조 원');
  assert.equal(E.formatManwon(1500000000000), '1조 5,000억 원');
  assert.equal(E.formatManwon(25000000000000), '25조 원');
});

test('건강보험료 하한: 월 보수 약 28만 원 미만은 본인 부담 10,080원으로 계산된다', () => {
  const n = E.estimateNet(3000000); // 월 25만 원 → 계산값 8,980원 < 하한
  assert.equal(n.deductions.healthMonthly, 10080);
  assert.equal(n.deductions.ltcMonthly, Math.floor(10080 * (0.9448 / 7.19) / 10 + 1e-9) * 10);
  const above = E.estimateNet(3600000); // 월 30만 원 → 계산값 10,790원 > 하한
  assert.equal(above.deductions.healthMonthly, 10780);
});

test('금액 입력 파싱', () => {
  assert.equal(E.parseAmount('1,500,000원'), 1500000);
  assert.equal(E.parseAmount('₩36,000,000'), 36000000);
  assert.equal(E.parseAmount('abc'), 0);
  assert.equal(E.parseAmount(''), 0);
  assert.equal(E.parseAmount(null), 0);
  assert.equal(E.parseAmount('99999999999999999999'), 999999999999999); // 15자리 제한
});

test('공유 한 줄 텍스트: 한 줄·핵심 숫자·URL 포함, 0원도 안전', () => {
  const text = E.buildShareText({ gross: 36000000, weeklyHours: 40, dailySpend: 5500, ratePct: 5 });
  assert.ok(!text.includes('\n'));
  assert.ok(text.includes('내 연봉은 몇 초?'));
  assert.ok(text.includes('₩2,609,777'));
  assert.ok(text.includes('커피 5,500원 = 21분 55초'));
  assert.ok(text.includes('5년 1,138만 원'));
  assert.ok(text.includes('자유 133일'));
  assert.ok(text.includes('연봉 +500만'));
  assert.ok(text.includes('tlschs10038.github.io/salary-lens/'));

  const zero = E.buildShareText({ gross: 0, weeklyHours: 40, dailySpend: 0, ratePct: 5 });
  assert.ok(!/NaN|Infinity|undefined/.test(zero), zero);
  const weird = E.buildShareText();
  assert.ok(weird.includes('내 연봉은 몇 초?'));
  assert.ok(!/NaN|Infinity/.test(weird));
});

test('전체 파이프라인: 프리셋 4종 모두 유한한 결과를 낸다', () => {
  const presets = [
    { id: 'intern', gross: 26000000, weeklyHours: 30 },
    { id: 'starter', gross: 36000000, weeklyHours: 40 },
    { id: 'mid', gross: 55000000, weeklyHours: 40 },
    { id: 'senior', gross: 100000000, weeklyHours: 40 }
  ];
  for (const p of presets) {
    const lr = E.laborRates(p.gross, p.weeklyHours);
    assert.ok(lr.perSecond > 0 && Number.isFinite(lr.perSecond), p.id);
    const fv5 = E.futureValue(5500, 5, 5);
    const days = E.freeDays(fv5.futureValue, lr.monthlyNet);
    assert.ok(days > 0 && Number.isFinite(days), p.id);
    const rc = E.raiseComparison(p.gross, 5000000);
    assert.ok(rc.netMonthlyIncrease > 0 && Number.isFinite(rc.retainedPct), p.id);
    const share = E.buildShareText({ gross: p.gross, weeklyHours: p.weeklyHours, dailySpend: 5500, ratePct: 5 });
    assert.ok(!/NaN|Infinity/.test(share), p.id);
    assert.ok(E.secondsForAmount(5500, lr.perSecond) > 0, p.id);
  }
});
