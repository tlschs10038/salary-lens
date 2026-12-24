/*!
 * Salary Lens — calculation engine (UMD, zero dependencies)
 * 내 연봉은 몇 초? · https://tlschs10038.github.io/salary-lens/
 *
 * 2026년 귀속 근로소득 및 2026년 4대보험 근로자 부담 요율 기준 간이 추정.
 * 모든 계산은 순수 함수이며 브라우저 메모리에서만 실행됩니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SalaryLens = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_AMOUNT = 1e15;

  var RATES_2026 = Object.freeze({
    // 4대보험 (근로자 부담, 2026년)
    pensionRate: 0.0475, // 국민연금 총 9.5% 중 근로자 4.75%
    pensionBaseMin: 410000, // 기준소득월액 하한 (2026.7~2027.6)
    pensionBaseMax: 6590000, // 기준소득월액 상한 (2026.7~2027.6)
    healthRate: 0.03595, // 건강보험 총 7.19% 중 근로자 3.595%
    healthMonthlyCap: 4591740, // 근로자 건강보험료 월 상한 (총액 9,183,480원의 50%)
    healthMonthlyMin: 10080, // 근로자 건강보험료 월 하한 (2026년 보수월액보험료 하한 20,160원의 50%; 월 보수 약 28만 원 미만)
    ltcRatio: 0.9448 / 7.19, // 장기요양보험료 = 건강보험료 × 0.9448 / 7.19
    employmentRate: 0.009, // 고용보험 실업급여분 1.8% 중 근로자 0.9%
    // 소득세 (2026년 귀속)
    basicDeduction: 1500000, // 본인 기본공제 1명
    standardTaxCredit: 130000, // 표준세액공제 13만 원 (소득세법 제59조의4 제9항; 특별소득공제와 택일)
    earnedCreditRateLow: 0.55, // 산출세액 130만 원 이하 55%
    earnedCreditRateHigh: 0.3, // 130만 원 초과분 30%
    earnedCreditThreshold: 1300000,
    earnedCreditBase: 715000
  });

  // 종합소득 기본세율표 (소득세법 제55조, 2026년 귀속)
  var TAX_BRACKETS = Object.freeze([
    { upTo: 14000000, rate: 0.06, deduction: 0 },
    { upTo: 50000000, rate: 0.15, deduction: 1260000 },
    { upTo: 88000000, rate: 0.24, deduction: 5760000 },
    { upTo: 150000000, rate: 0.35, deduction: 15440000 },
    { upTo: 300000000, rate: 0.38, deduction: 19940000 },
    { upTo: 500000000, rate: 0.4, deduction: 25940000 },
    { upTo: 1000000000, rate: 0.42, deduction: 35940000 },
    { upTo: Infinity, rate: 0.45, deduction: 65940000 }
  ]);

  var MONTHS_PER_YEAR = 12;
  var DAYS_PER_YEAR = 365;
  var WEEKS_PER_YEAR = 52;

  function toFiniteNumber(value) {
    var n = typeof value === 'number' ? value : parseFloat(String(value).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  function sanitizeAmount(value) {
    var n = toFiniteNumber(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(n, MAX_AMOUNT);
  }

  function clamp(n, min, max) {
    return Math.min(Math.max(n, min), max);
  }

  function floor10(n) {
    // +1e-6: 3,000,000 × 0.009 같은 부동소수점 오차(26,999.999…)를 27,000으로 바로잡는다.
    return Math.floor(n / 10 + 1e-6) * 10;
  }

  function floor1000(n) {
    return Math.floor(n / 1000 + 1e-6) * 1000;
  }

  /* ---------------------------------------------------------------- format */

  function formatInt(n) {
    var v = toFiniteNumber(n);
    if (!Number.isFinite(v)) return '0';
    var rounded = Math.round(v);
    var sign = rounded < 0 ? '-' : '';
    var digits = String(Math.abs(rounded));
    var out = '';
    for (var i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
      out += digits[i];
    }
    return sign + out;
  }

  function formatWon(n) {
    return '₩' + formatInt(Math.max(0, toFiniteNumber(n)));
  }

  function formatWonDecimals(n, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var v = Math.max(0, toFiniteNumber(n));
    var fixed = v.toFixed(d);
    var parts = fixed.split('.');
    return '₩' + formatInt(parts[0]) + (parts[1] ? '.' + parts[1] : '');
  }

  function formatManwon(n) {
    var v = Math.max(0, toFiniteNumber(n));
    if (v === 0) return '0원';
    if (v < 10000) return formatInt(v) + '원';
    if (v < 100000000) {
      var man = Math.round(v / 10000);
      if (man < 10000) return formatInt(man) + '만 원';
      return '1억 원';
    }
    if (v < 1e12) {
      var eok = Math.floor(v / 100000000);
      var restMan = Math.floor((v % 100000000) / 10000);
      return formatInt(eok) + '억' + (restMan > 0 ? ' ' + formatInt(restMan) + '만 원' : ' 원');
    }
    var jo = Math.floor(v / 1e12);
    var restEok = Math.floor((v % 1e12) / 100000000);
    var restMan2 = Math.floor((v % 100000000) / 10000);
    return (
      formatInt(jo) +
      '조' +
      (restEok > 0 ? ' ' + formatInt(restEok) + '억' : '') +
      (restMan2 > 0 ? ' ' + formatInt(restMan2) + '만 원' : ' 원')
    );
  }

  function parseAmount(text) {
    var digits = String(text == null ? '' : text).replace(/[^\d]/g, '').slice(0, 15);
    if (!digits) return 0;
    var n = parseInt(digits, 10);
    return Number.isFinite(n) ? Math.min(n, MAX_AMOUNT) : 0;
  }

  /* ------------------------------------------------------------------- tax */

  function earnedIncomeDeduction(gross) {
    var g = sanitizeAmount(gross);
    if (g === 0) return 0;
    var d;
    if (g <= 5000000) d = g * 0.7;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.4;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.max(0, Math.min(d, 20000000, g));
  }

  function progressiveTax(taxBase) {
    var base = Math.max(0, toFiniteNumber(taxBase));
    if (base === 0) return 0;
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      var b = TAX_BRACKETS[i];
      if (base <= b.upTo) {
        return Math.max(0, Math.floor(base * b.rate - b.deduction + 1e-6));
      }
    }
    return 0;
  }

  function earnedTaxCreditLimit(gross) {
    var g = sanitizeAmount(gross);
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  function earnedTaxCredit(calculatedTax, gross) {
    var calc = Math.max(0, toFiniteNumber(calculatedTax));
    if (calc === 0) return 0;
    var credit;
    if (calc <= RATES_2026.earnedCreditThreshold) {
      credit = calc * RATES_2026.earnedCreditRateLow;
    } else {
      credit =
        RATES_2026.earnedCreditBase +
        (calc - RATES_2026.earnedCreditThreshold) * RATES_2026.earnedCreditRateHigh;
    }
    return Math.max(0, Math.min(credit, earnedTaxCreditLimit(gross), calc));
  }

  /* ------------------------------------------------------- net salary (연봉) */

  function zeroBreakdown() {
    return {
      gross: 0,
      monthlyGross: 0,
      earnedIncomeDeduction: 0,
      laborIncome: 0,
      taxBase: 0,
      specialDeduction: 0,
      calculatedTax: 0,
      earnedCredit: 0,
      standardCredit: 0,
      deductionMode: 'standard',
      determinedTax: 0,
      localTax: 0,
      totalIncomeTax: 0,
      deductions: {
        pensionMonthly: 0,
        healthMonthly: 0,
        ltcMonthly: 0,
        employmentMonthly: 0,
        insuranceMonthly: 0,
        insuranceAnnual: 0,
        pensionAnnual: 0,
        healthAnnual: 0,
        ltcAnnual: 0,
        employmentAnnual: 0,
        incomeTaxAnnual: 0,
        totalAnnual: 0
      },
      netAnnual: 0,
      netMonthly: 0,
      effectiveDeductionRate: 0
    };
  }

  /**
   * 세전 연봉(gross) → 2026년 기준 간이 실수령액.
   * 가정: 비과세 없음, 본인 1인 기본공제, 매월 균등 지급.
   * 소득세는 다음 두 방식이 택일이므로 산출 세액이 적은 쪽을 쓴다(소득세법 제52조 제1항·제59조의4 제9항).
   *  - 특별소득공제: 연금보험료공제(제51조의3) + 근로자 부담 건강보험·장기요양·고용보험료 공제, 표준세액공제 없음
   *  - 표준세액공제: 연금보험료공제(제51조의3) + 표준세액공제 13만 원, 특별소득공제 없음
   */
  function estimateNet(grossInput) {
    var gross = sanitizeAmount(grossInput);
    if (gross === 0) return zeroBreakdown();

    var R = RATES_2026;
    var monthlyGross = gross / MONTHS_PER_YEAR;

    // 국민연금: 기준소득월액(천원 미만 절사, 41만~659만) × 4.75%
    var pensionBase = clamp(floor1000(monthlyGross), R.pensionBaseMin, R.pensionBaseMax);
    var pensionMonthly = floor10(pensionBase * R.pensionRate);

    // 건강보험: 보수월액 × 3.595% (월 상한·하한 적용)
    var healthMonthly = Math.min(Math.max(floor10(monthlyGross * R.healthRate), R.healthMonthlyMin), R.healthMonthlyCap);

    // 장기요양: 근로자 건강보험료 × 0.9448 / 7.19
    var ltcMonthly = floor10(healthMonthly * R.ltcRatio);

    // 고용보험: 보수월액 × 0.9%
    var employmentMonthly = floor10(monthlyGross * R.employmentRate);

    var insuranceMonthly = pensionMonthly + healthMonthly + ltcMonthly + employmentMonthly;
    var insuranceAnnual = insuranceMonthly * MONTHS_PER_YEAR;

    var earnedDeduction = earnedIncomeDeduction(gross);
    var laborIncome = gross - earnedDeduction;

    // 소득공제: 본인 기본공제는 두 방식 모두 적용되고,
    // 국민연금 연금보험료공제(제51조의3)도 두 방식 모두 적용된다.
    // 근로자 부담 건강보험·장기요양·고용보험료는 특별소득공제(제52조 제1항) 대상이지만
    // 표준세액공제 13만 원(제59조의4 제9항)과는 택일이라 함께 받을 수 없다.
    var pensionAnnual = pensionMonthly * MONTHS_PER_YEAR;
    var specialDeductionAnnual = (healthMonthly + ltcMonthly + employmentMonthly) * MONTHS_PER_YEAR;

    function taxBranch(insuranceDeduction, standardCreditAllowance, mode) {
      var deductions = Math.min(laborIncome, R.basicDeduction + insuranceDeduction);
      var branchTaxBase = Math.max(0, Math.floor(laborIncome - deductions));
      var branchCalculatedTax = progressiveTax(branchTaxBase);
      var branchEarnedCredit = Math.floor(earnedTaxCredit(branchCalculatedTax, gross) + 1e-6);
      var afterEarnedCredit = Math.max(0, branchCalculatedTax - branchEarnedCredit);
      var branchStandardCredit = Math.min(standardCreditAllowance, afterEarnedCredit);
      var branchDeterminedTax = Math.max(0, afterEarnedCredit - branchStandardCredit);
      return {
        mode: mode,
        taxBase: branchTaxBase,
        calculatedTax: branchCalculatedTax,
        earnedCredit: branchEarnedCredit,
        standardCredit: branchStandardCredit,
        determinedTax: branchDeterminedTax
      };
    }

    // 특별소득공제 분기: 연금보험료공제 + 건강·장기요양·고용보험료 공제, 표준세액공제 0
    var specialBranch = taxBranch(pensionAnnual + specialDeductionAnnual, 0, 'special');
    // 표준세액공제 분기: 연금보험료공제 + 표준세액공제 13만 원, 특별소득공제 0
    var standardBranch = taxBranch(pensionAnnual, R.standardTaxCredit, 'standard');
    // 결정세액(소득세)이 작은 쪽을 적용하고, 같으면 특별소득공제를 쓴다.
    var chosen = specialBranch.determinedTax <= standardBranch.determinedTax ? specialBranch : standardBranch;

    var taxBase = chosen.taxBase;
    var specialDeduction = chosen.mode === 'special' ? specialDeductionAnnual : 0;
    var calculatedTax = chosen.calculatedTax;
    var earnedCredit = chosen.earnedCredit;
    var standardCredit = chosen.standardCredit;
    var deductionMode = chosen.mode;
    var determinedTax = chosen.determinedTax;
    var localTax = Math.floor(determinedTax * 0.1 + 1e-6);
    var totalIncomeTax = determinedTax + localTax;

    var netAnnual = Math.max(0, gross - insuranceAnnual - totalIncomeTax);

    return {
      gross: gross,
      monthlyGross: monthlyGross,
      earnedIncomeDeduction: earnedDeduction,
      laborIncome: laborIncome,
      taxBase: taxBase,
      specialDeduction: specialDeduction,
      calculatedTax: calculatedTax,
      earnedCredit: earnedCredit,
      standardCredit: standardCredit,
      deductionMode: deductionMode,
      determinedTax: determinedTax,
      localTax: localTax,
      totalIncomeTax: totalIncomeTax,
      deductions: {
        pensionMonthly: pensionMonthly,
        healthMonthly: healthMonthly,
        ltcMonthly: ltcMonthly,
        employmentMonthly: employmentMonthly,
        insuranceMonthly: insuranceMonthly,
        insuranceAnnual: insuranceAnnual,
        pensionAnnual: pensionMonthly * MONTHS_PER_YEAR,
        healthAnnual: healthMonthly * MONTHS_PER_YEAR,
        ltcAnnual: ltcMonthly * MONTHS_PER_YEAR,
        employmentAnnual: employmentMonthly * MONTHS_PER_YEAR,
        incomeTaxAnnual: totalIncomeTax,
        totalAnnual: insuranceAnnual + totalIncomeTax
      },
      netAnnual: netAnnual,
      netMonthly: netAnnual / MONTHS_PER_YEAR,
      effectiveDeductionRate: gross > 0 ? (gross - netAnnual) / gross : 0
    };
  }

  /**
   * 월 실수령액(monthlyNet) → 역산한 세전 연봉(만 원 단위 반올림).
   * 단조 증가하는 estimateNet을 이분 탐색으로 뒤집는다.
   */
  function grossFromNetMonthly(monthlyNetInput) {
    var monthlyNet = sanitizeAmount(monthlyNetInput);
    if (monthlyNet === 0) return 0;
    var targetAnnual = monthlyNet * MONTHS_PER_YEAR;

    var low = 0;
    var high = Math.max(targetAnnual * 2, 12000000);
    var guard = 0;
    while (high < 2e14 && estimateNet(high).netAnnual < targetAnnual && guard < 60) {
      high *= 2;
      guard += 1;
    }
    for (var i = 0; i < 80; i++) {
      var mid = (low + high) / 2;
      if (estimateNet(mid).netAnnual < targetAnnual) low = mid;
      else high = mid;
    }
    return Math.round(high / 10000) * 10000;
  }

  /* --------------------------------------------------- time-value (노동 카운터) */

  /**
   * 세전 연봉과 주당 근무시간 → 초·분·시간·일당 실수령액.
   */
  function laborRates(grossInput, weeklyHoursInput) {
    var gross = sanitizeAmount(grossInput);
    var weeklyHours = clamp(toFiniteNumber(weeklyHoursInput), 0, 168);
    var breakdown = estimateNet(gross);
    var annualWorkHours = weeklyHours * WEEKS_PER_YEAR;
    var workdayHours = weeklyHours / 5;
    var secondsPerYear = annualWorkHours * 3600;
    var perSecond = secondsPerYear > 0 ? breakdown.netAnnual / secondsPerYear : 0;
    var perMinute = perSecond * 60;
    var perHour = perSecond * 3600;
    var perWorkday = perHour * workdayHours;

    return {
      gross: gross,
      weeklyHours: weeklyHours,
      workdayHours: workdayHours,
      annualWorkHours: annualWorkHours,
      monthlyNet: breakdown.netMonthly,
      annualNet: breakdown.netAnnual,
      perSecond: perSecond,
      perMinute: perMinute,
      perHour: perHour,
      perWorkday: perWorkday,
      breakdown: breakdown
    };
  }

  function secondsForAmount(amountInput, perSecondInput) {
    var amount = sanitizeAmount(amountInput);
    var perSecond = toFiniteNumber(perSecondInput);
    if (amount === 0 || perSecond <= 0) return 0;
    return amount / perSecond;
  }

  /**
   * 초 → 사람이 읽는 근무 시간 문자열.
   * 1일 = 하루 근무시간(주당 근무시간 ÷ 5; 기본 8시간).
   */
  function formatDuration(secondsInput, workdayHoursInput) {
    var raw = toFiniteNumber(secondsInput);
    var workdayHours = toFiniteNumber(workdayHoursInput);
    if (!(workdayHours > 0) || workdayHours > 24) workdayHours = 8;

    if (!(raw > 0)) {
      return { totalSeconds: 0, days: 0, hours: 0, minutes: 0, seconds: 0, primary: '0초', hoursDecimal: 0 };
    }

    var total = Math.round(raw);
    if (total < 1) {
      return { totalSeconds: raw, days: 0, hours: 0, minutes: 0, seconds: 0, primary: '1초 미만', hoursDecimal: raw / 3600 };
    }

    var workdaySeconds = workdayHours * 3600;
    var days = Math.floor(total / workdaySeconds);
    var remainder = total % workdaySeconds;
    var hours = Math.floor(remainder / 3600);
    var minutes = Math.floor((remainder % 3600) / 60);
    var seconds = remainder % 60;
    var primary;

    if (days >= 1) {
      primary = formatInt(days) + '일' + (hours > 0 ? ' ' + hours + '시간' : '');
    } else if (total >= 3600) {
      primary = hours + '시간' + (minutes > 0 ? ' ' + minutes + '분' : '');
    } else if (total >= 60) {
      var m = Math.floor(total / 60);
      var s = total % 60;
      primary = m + '분' + (s > 0 ? ' ' + s + '초' : '');
    } else {
      primary = total + '초';
    }

    return {
      totalSeconds: raw,
      days: days,
      hours: hours,
      minutes: minutes,
      seconds: seconds,
      primary: primary,
      hoursDecimal: raw / 3600
    };
  }

  /* ------------------------------------------------------- habit compounding */

  /**
   * 매일 dailyAmount를 연 ratePct% 복리로 years년 모으면?
   * 매달 말 납입(월 납입액 = daily × 365 / 12), 월 복리(연 수익률 ÷ 12) 가정.
   */
  function futureValue(dailyAmountInput, annualRatePctInput, yearsInput) {
    var daily = sanitizeAmount(dailyAmountInput);
    var ratePct = clamp(toFiniteNumber(annualRatePctInput), 0, 100);
    var years = Math.max(0, toFiniteNumber(yearsInput));
    var months = Math.round(years * MONTHS_PER_YEAR);
    var principal = daily * DAYS_PER_YEAR * years;
    if (daily === 0 || months === 0) {
      return { years: years, months: months, principal: principal, futureValue: principal, growth: 0 };
    }
    var monthly = (daily * DAYS_PER_YEAR) / MONTHS_PER_YEAR;
    var i = ratePct / 100 / MONTHS_PER_YEAR;
    var fv = i === 0 ? monthly * months : monthly * ((Math.pow(1 + i, months) - 1) / i);
    return {
      years: years,
      months: months,
      principal: principal,
      futureValue: fv,
      growth: Math.max(0, fv - principal)
    };
  }

  function habitSeries(dailyAmountInput, annualRatePctInput, maxYearsInput) {
    var maxYears = clamp(Math.round(maxYearsInput === undefined ? 10 : toFiniteNumber(maxYearsInput)), 1, 40);
    var series = [];
    for (var y = 1; y <= maxYears; y++) {
      var point = futureValue(dailyAmountInput, annualRatePctInput, y);
      series.push({
        year: y,
        principal: point.principal,
        futureValue: point.futureValue,
        growth: point.growth
      });
    }
    return series;
  }

  /**
   * 일 안 해도 되는 날 수 = 불려진 돈 ÷ 하루 생활비(월 실수령 × 12 ÷ 365).
   */
  function freeDays(futureValueInput, monthlyNetInput) {
    var fv = sanitizeAmount(futureValueInput);
    var monthlyNet = sanitizeAmount(monthlyNetInput);
    if (fv === 0 || monthlyNet === 0) return 0;
    var dailyCost = (monthlyNet * MONTHS_PER_YEAR) / DAYS_PER_YEAR;
    return fv / dailyCost;
  }

  /* --------------------------------------------------------- raise comparison */

  /**
   * 연봉 인상 전후의 세후 체감 비교.
   */
  function raiseComparison(grossInput, raiseAmountInput) {
    var gross = sanitizeAmount(grossInput);
    var raiseAmount = raiseAmountInput === undefined ? 5000000 : sanitizeAmount(raiseAmountInput);
    var before = estimateNet(gross);
    var after = estimateNet(gross + raiseAmount);

    var nominalAnnual = raiseAmount;
    var nominalMonthly = raiseAmount / MONTHS_PER_YEAR;
    var netAnnualIncrease = after.netAnnual - before.netAnnual;
    var netMonthlyIncrease = netAnnualIncrease / MONTHS_PER_YEAR;
    var netDailyIncrease = netAnnualIncrease / DAYS_PER_YEAR;
    var retainedPct = raiseAmount > 0 ? (netAnnualIncrease / raiseAmount) * 100 : 0;
    var insuranceIncrease = after.deductions.insuranceAnnual - before.deductions.insuranceAnnual;
    var taxIncrease = after.deductions.incomeTaxAnnual - before.deductions.incomeTaxAnnual;

    return {
      grossBefore: gross,
      grossAfter: gross + raiseAmount,
      raiseAmount: raiseAmount,
      nominalAnnual: nominalAnnual,
      nominalMonthly: nominalMonthly,
      netAnnualIncrease: netAnnualIncrease,
      netMonthlyIncrease: netMonthlyIncrease,
      netDailyIncrease: netDailyIncrease,
      retainedPct: retainedPct,
      insuranceIncrease: insuranceIncrease,
      taxIncrease: taxIncrease,
      before: before,
      after: after
    };
  }

  /* ----------------------------------------------------------- share text */

  function buildShareText(params) {
    var p = params || {};
    var gross = sanitizeAmount(p.gross);
    var weeklyHours = clamp(toFiniteNumber(p.weeklyHours === undefined ? 40 : p.weeklyHours), 0, 168);
    var dailySpend = sanitizeAmount(p.dailySpend === undefined ? 5500 : p.dailySpend);
    var ratePct = clamp(toFiniteNumber(p.ratePct === undefined ? 5 : p.ratePct), 0, 100);

    var lr = laborRates(gross, weeklyHours);
    var net = lr.breakdown;
    var workdayHours = lr.workdayHours;

    var coffee = formatDuration(secondsForAmount(5500, lr.perSecond), workdayHours).primary;
    var phone = formatDuration(secondsForAmount(1500000, lr.perSecond), workdayHours).primary;

    var fv5 = futureValue(dailySpend, ratePct, 5);
    var fv10 = futureValue(dailySpend, ratePct, 10);
    var days5 = freeDays(fv5.futureValue, net.netMonthly);
    var days10 = freeDays(fv10.futureValue, net.netMonthly);
    var rc = raiseComparison(gross, 5000000);

    return (
      '내 연봉은 몇 초? | 세전 ' +
      formatManwon(gross) +
      '·주 ' +
      Math.round(weeklyHours) +
      '시간 → 월 실수령 ' +
      formatWon(net.netMonthly) +
      ' (초당 ' +
      formatWonDecimals(lr.perSecond) +
      '·시간당 ' +
      formatWon(lr.perHour) +
      ') | 커피 5,500원 = ' +
      coffee +
      '·스마트폰 150만 원 = ' +
      phone +
      ' | 매일 ' +
      formatInt(dailySpend) +
      '원·연 ' +
      ratePct +
      '% 복리: 5년 ' +
      formatManwon(fv5.futureValue) +
      '(자유 ' +
      formatInt(days5) +
      '일), 10년 ' +
      formatManwon(fv10.futureValue) +
      '(자유 ' +
      formatInt(days10) +
      '일) | 연봉 +500만 → 월 세후 +' +
      formatWon(rc.netMonthlyIncrease) +
      '·하루 +' +
      formatWon(rc.netDailyIncrease) +
      ' | tlschs10038.github.io/salary-lens/'
    );
  }

  return {
    RATES_2026: RATES_2026,
    TAX_BRACKETS: TAX_BRACKETS,
    sanitizeAmount: sanitizeAmount,
    formatInt: formatInt,
    formatWon: formatWon,
    formatWonDecimals: formatWonDecimals,
    formatManwon: formatManwon,
    parseAmount: parseAmount,
    earnedIncomeDeduction: earnedIncomeDeduction,
    progressiveTax: progressiveTax,
    earnedTaxCreditLimit: earnedTaxCreditLimit,
    earnedTaxCredit: earnedTaxCredit,
    estimateNet: estimateNet,
    grossFromNetMonthly: grossFromNetMonthly,
    laborRates: laborRates,
    secondsForAmount: secondsForAmount,
    formatDuration: formatDuration,
    futureValue: futureValue,
    habitSeries: habitSeries,
    freeDays: freeDays,
    raiseComparison: raiseComparison,
    buildShareText: buildShareText
  };
});
