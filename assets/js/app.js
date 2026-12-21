/*!
 * Salary Lens — UI controller
 * 모든 계산은 브라우저 메모리에서만 실행됩니다. 저장·전송·쿠키 없음.
 */
(function () {
  'use strict';

  var E = window.SalaryLens;
  if (!E) return;

  var PRESETS = {
    intern: { gross: 26000000, weeklyHours: 30 },
    starter: { gross: 36000000, weeklyHours: 40 },
    mid: { gross: 55000000, weeklyHours: 40 },
    senior: { gross: 100000000, weeklyHours: 40 }
  };
  var RAISE_AMOUNT = 5000000;
  var DAILY_REFERENCE = 5500;

  var state = {
    mode: 'gross',
    gross: 36000000,
    netInput: 2620000,
    weeklyHours: 40,
    dailySpend: 5500,
    ratePct: 5,
    customAmount: 120000
  };

  function $(id) {
    return document.getElementById(id);
  }

  function trimNum(n) {
    var rounded = Math.round(n * 10) / 10;
    return String(rounded);
  }

  function signedWon(n) {
    var rounded = Math.round(n);
    var sign = rounded < 0 ? '−' : '+';
    return sign + E.formatWon(Math.abs(rounded));
  }

  function hoursLabel(seconds) {
    if (!(seconds > 0)) return '—';
    var hours = seconds / 3600;
    if (hours < 1000) return hours.toFixed(hours < 10 ? 2 : 1) + '시간';
    return E.formatInt(hours) + '시간';
  }

  /* --------------------------------------------------------- money inputs */

  function bindMoneyInput(input, maxDigits, onChange) {
    if (!input) return;
    input.addEventListener('input', function () {
      var raw = input.value;
      var caret = input.selectionStart == null ? raw.length : input.selectionStart;
      var digitsBefore = raw.slice(0, caret).replace(/\D/g, '').length;
      var digits = raw
        .replace(/\D/g, '')
        .slice(0, maxDigits)
        .replace(/^0+(?=\d)/, '');
      var value = digits ? parseInt(digits, 10) : 0;
      var formatted = value ? E.formatInt(value) : '';
      input.value = formatted;
      if (document.activeElement === input) {
        var pos = 0;
        var seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          if (/\d/.test(formatted.charAt(pos))) seen += 1;
          pos += 1;
        }
        try {
          input.setSelectionRange(pos, pos);
        } catch (err) {
          /* 일부 브라우저는 미지원 — 무시 */
        }
      }
      onChange(value);
    });
  }

  function fillRange(rangeEl, value, min, max) {
    var pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
    rangeEl.style.setProperty('--pct', Math.max(0, Math.min(100, pct)) + '%');
  }

  /* ------------------------------------------------------- live counter */

  var hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  function nowMs() {
    return hasPerf ? performance.now() : Date.now();
  }

  var counter = {
    running: true,
    accumulatedMs: 0,
    startedAt: nowMs(),
    accumulatedMoney: 0,
    rate: 0
  };
  var rafId = null;
  var lastWorkdayHours = 8;

  function counterMoneyAt(now) {
    var runningMs = counter.running ? Math.max(0, now - counter.startedAt) : 0;
    return counter.accumulatedMoney + (runningMs / 1000) * counter.rate;
  }

  function syncCounterRate(newRate) {
    var rate = newRate > 0 && isFinite(newRate) ? newRate : 0;
    if (Math.abs(rate - counter.rate) < 1e-12) return;
    var now = nowMs();
    if (counter.running) {
      counter.accumulatedMoney = counterMoneyAt(now);
      counter.startedAt = now;
    }
    counter.rate = rate;
  }

  function renderCounterFrame() {
    var now = nowMs();
    var ms = counter.accumulatedMs + (counter.running ? Math.max(0, now - counter.startedAt) : 0);
    var money = counterMoneyAt(now);
    var amountEl = $('counterAmount');
    var text = E.formatInt(Math.floor(money + 1e-6));
    if (amountEl && amountEl.textContent !== text) {
      amountEl.textContent = text;
      var moneyBox = amountEl.parentNode;
      if (moneyBox && moneyBox.classList) {
        moneyBox.classList.toggle('is-long', text.length > 9);
      }
    }
    var elapsedEl = $('elapsed');
    if (elapsedEl) {
      var totalSec = Math.floor(ms / 1000);
      var hh = Math.floor(totalSec / 3600);
      var mm = Math.floor((totalSec % 3600) / 60);
      var ss = totalSec % 60;
      var et =
        (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
      if (elapsedEl.textContent !== et) elapsedEl.textContent = et;
    }

    // 다음 커피 한 잔까지의 진행률 (기준 금액 5,500원)
    var cupTotal = $('cupTotal');
    if (cupTotal) {
      var ref = DAILY_REFERENCE;
      var inCup = money % ref;
      var pct = Math.floor((inCup / ref) * 100);
      var pctText = pct + '%';
      if ($('cupPct').textContent !== pctText) $('cupPct').textContent = pctText;
      var countText = E.formatInt(Math.floor(money / ref)) + '잔';
      if ($('cupCount').textContent !== countText) $('cupCount').textContent = countText;
      var totalText = '₩' + E.formatInt(Math.floor(money));
      if (cupTotal.textContent !== totalText) cupTotal.textContent = totalText;
      var cupsText = (money / ref).toFixed(2) + '잔';
      if ($('cupCups').textContent !== cupsText) $('cupCups').textContent = cupsText;
      var fill = $('cupFill');
      if (fill) fill.style.width = pct + '%';
      var remain = counter.rate > 0 ? (ref - inCup) / counter.rate : 0;
      var etaText = counter.rate > 0 ? E.formatDuration(remain, lastWorkdayHours).primary : '—';
      if ($('cupEta').textContent !== etaText) $('cupEta').textContent = etaText;
    }
  }

  function tick() {
    renderCounterFrame();
    rafId = counter.running ? window.requestAnimationFrame(tick) : null;
  }

  function updateCounterUI() {
    var panel = document.querySelector('.lens-panel');
    var stateEl = $('counterState');
    var toggleBtn = $('toggleCounter');
    if (panel) panel.classList.toggle('is-paused', !counter.running);
    if (stateEl) stateEl.textContent = counter.running ? '가동 중' : '일시정지';
    if (toggleBtn) {
      toggleBtn.textContent = counter.running ? '일시정지' : '계속';
      toggleBtn.setAttribute('aria-pressed', counter.running ? 'false' : 'true');
    }
  }

  function initCounter() {
    var toggleBtn = $('toggleCounter');
    var resetBtn = $('resetCounter');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        var now = nowMs();
        if (counter.running) {
          counter.accumulatedMoney = counterMoneyAt(now);
          counter.accumulatedMs += Math.max(0, now - counter.startedAt);
          counter.running = false;
          if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
          }
          renderCounterFrame();
        } else {
          counter.startedAt = now;
          counter.running = true;
          if (!rafId) rafId = window.requestAnimationFrame(tick);
        }
        updateCounterUI();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        counter.accumulatedMoney = 0;
        counter.accumulatedMs = 0;
        counter.startedAt = nowMs();
        renderCounterFrame();
        if (counter.running && !rafId) rafId = window.requestAnimationFrame(tick);
      });
    }
    updateCounterUI();
    rafId = window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ chart svg */

  function shortManwon(n) {
    if (!(n > 0)) return '0';
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '억';
    return E.formatInt(Math.round(n / 10000)) + '만';
  }

  function buildHabitChart(series) {
    var holder = $('habitChart');
    if (!holder) return;
    var last = series[series.length - 1];
    var max = last && last.futureValue > 0 ? last.futureValue : 1;

    var W = 480;
    var H = 200;
    var left = 30;
    var right = 10;
    var top = 22;
    var base = 172;
    var plotH = base - top;
    var plotW = W - left - right;
    var step = plotW / series.length;
    var barW = Math.min(26, step * 0.58);

    var svg = [];
    svg.push(
      '<svg viewBox="0 0 ' +
        W +
        ' ' +
        H +
        '" role="presentation" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'
    );
    // gridlines
    svg.push('<line class="hc-grid" x1="' + left + '" y1="' + top + '" x2="' + (W - right) + '" y2="' + top + '"/>');
    svg.push(
      '<line class="hc-grid" x1="' +
        left +
        '" y1="' +
        (top + plotH / 2) +
        '" x2="' +
        (W - right) +
        '" y2="' +
        (top + plotH / 2) +
        '"/>'
    );

    for (var i = 0; i < series.length; i++) {
      var p = series[i];
      var x = left + i * step + (step - barW) / 2;
      var fvH = Math.max(0, (p.futureValue / max) * plotH);
      var principalH = Math.max(0, (p.principal / max) * plotH);
      if (principalH > fvH) principalH = fvH;
      var growthH = Math.max(0, fvH - principalH);
      var fvY = base - fvH;
      var principalY = base - principalH;
      var highlight = p.year === 5 || p.year === 10;
      svg.push('<g class="bar-col' + (highlight ? ' hc-hl' : '') + '">');
      svg.push('<title>' + p.year + '년 후 ' + E.formatWon(Math.round(p.futureValue)) + '</title>');
      if (principalH > 0) {
        svg.push(
          '<rect class="hc-principal" x="' +
            x.toFixed(2) +
            '" y="' +
            principalY.toFixed(2) +
            '" width="' +
            barW.toFixed(2) +
            '" height="' +
            principalH.toFixed(2) +
            '"/>'
        );
      }
      if (growthH > 0.01) {
        svg.push(
          '<rect class="hc-growth" x="' +
            x.toFixed(2) +
            '" y="' +
            fvY.toFixed(2) +
            '" width="' +
            barW.toFixed(2) +
            '" height="' +
            growthH.toFixed(2) +
            '"/>'
        );
      }
      svg.push('</g>');

      if (p.year === 5 || p.year === 10) {
        svg.push(
          '<text class="hc-val" x="' +
            (x + barW / 2).toFixed(2) +
            '" y="' +
            Math.max(11, fvY - 6).toFixed(2) +
            '" text-anchor="middle">' +
            shortManwon(p.futureValue) +
            '</text>'
        );
      }
      if (p.year === 1 || p.year === 5 || p.year === 10) {
        svg.push(
          '<text class="hc-label" x="' +
            (x + barW / 2).toFixed(2) +
            '" y="' +
            (base + 17) +
            '" text-anchor="middle">' +
            p.year +
            '년</text>'
        );
      }
    }
    svg.push('<line class="hc-base" x1="' + left + '" y1="' + base + '" x2="' + (W - right) + '" y2="' + base + '"/>');
    svg.push('</svg>');
    holder.innerHTML = svg.join('');
  }

  /* ------------------------------------------------------------- renderAll */

  function renderPriceRows(lr) {
    var workdayHours = lr.workdayHours;
    var rows = document.querySelectorAll('.price-row[data-price]');
    var items = [];
    var maxSeconds = 0;
    var i;

    for (i = 0; i < rows.length; i++) {
      var row = rows[i];
      var price = Number(row.getAttribute('data-price')) || 0;
      var sec = E.secondsForAmount(price, lr.perSecond);
      items.push({ row: row, sec: sec });
      if (sec > maxSeconds) maxSeconds = sec;
    }

    var customSec = E.secondsForAmount(state.customAmount, lr.perSecond);
    if (customSec > maxSeconds) maxSeconds = customSec;
    if (!(maxSeconds > 0)) maxSeconds = 1;

    for (i = 0; i < items.length; i++) {
      var it = items[i];
      var timeEl = it.row.querySelector('[data-time]');
      var hoursEl = it.row.querySelector('[data-hours]');
      var barEl = it.row.querySelector('[data-bar]');
      if (timeEl) timeEl.textContent = E.formatDuration(it.sec, workdayHours).primary;
      if (hoursEl) hoursEl.textContent = hoursLabel(it.sec);
      if (barEl) barEl.style.width = it.sec > 0 ? Math.max(1.5, (it.sec / maxSeconds) * 100) + '%' : '0%';
    }

    var cTime = $('customTime');
    var cHours = $('customHours');
    var cBar = $('customBar');
    if (cTime) cTime.textContent = E.formatDuration(customSec, workdayHours).primary;
    if (cHours) cHours.textContent = hoursLabel(customSec);
    if (cBar) cBar.style.width = customSec > 0 ? Math.max(1.5, (customSec / maxSeconds) * 100) + '%' : '0%';

    var note = $('dayUnitNote');
    if (note) {
      note.textContent =
        '1일 = 근무 ' +
        trimNum(workdayHours) +
        '시간 기준 (주당 근무시간 ÷ 5일) · 점심시간과 유급휴가는 구분하지 않았습니다.';
    }
  }

  function renderHabit(net) {
    var fv5 = E.futureValue(state.dailySpend, state.ratePct, 5);
    var fv10 = E.futureValue(state.dailySpend, state.ratePct, 10);

    $('habit5Value').textContent = E.formatManwon(fv5.futureValue);
    $('habit10Value').textContent = E.formatManwon(fv10.futureValue);
    $('habit5Exact').textContent = E.formatWon(Math.round(fv5.futureValue));
    $('habit10Exact').textContent = E.formatWon(Math.round(fv10.futureValue));
    $('habit5Principal').textContent = E.formatWon(Math.round(fv5.principal));
    $('habit10Principal').textContent = E.formatWon(Math.round(fv10.principal));
    $('habit5Growth').textContent = '+' + E.formatWon(Math.round(fv5.growth));
    $('habit10Growth').textContent = '+' + E.formatWon(Math.round(fv10.growth));

    var days5 = E.freeDays(fv5.futureValue, net.netMonthly);
    var days10 = E.freeDays(fv10.futureValue, net.netMonthly);
    $('free5').textContent = E.formatInt(Math.round(days5));
    $('free10').textContent = E.formatInt(Math.round(days10));
    if (net.netMonthly > 0) {
      $('free5Months').textContent = '≈ ' + (days5 / 30.4375).toFixed(1) + '개월 치 생활비';
      $('free10Months').textContent = '≈ ' + (days10 / 30.4375).toFixed(1) + '개월 치 생활비';
    } else {
      $('free5Months').textContent = '월 실수령액을 먼저 입력하세요';
      $('free10Months').textContent = '월 실수령액을 먼저 입력하세요';
    }

    var series = E.habitSeries(state.dailySpend, state.ratePct, 10);
    buildHabitChart(series);
    var chart = $('habitChart');
    if (chart) {
      chart.setAttribute(
        'aria-label',
        '연도별 원금과 복리 수익 막대그래프. 5년 후 ' +
          E.formatManwon(fv5.futureValue) +
          ', 10년 후 ' +
          E.formatManwon(fv10.futureValue) +
          '.'
      );
    }
  }

  function renderRaise() {
    var rc = E.raiseComparison(state.gross, RAISE_AMOUNT);
    var before = rc.before;
    var after = rc.after;

    $('raiseFrom').textContent = E.formatManwon(before.gross);
    $('raiseMonthlyLead').textContent = signedWon(rc.netMonthlyIncrease);
    $('raiseNominal').textContent = '+' + E.formatInt(rc.nominalAnnual) + '원';
    $('raiseNominalMonthly').textContent = '+' + E.formatInt(rc.nominalMonthly) + '원';
    $('raiseNetMonthly').textContent = signedWon(rc.netMonthlyIncrease);
    $('raiseNetAnnual').textContent = signedWon(rc.netAnnualIncrease);
    $('raiseNetDaily').textContent = signedWon(rc.netDailyIncrease);

    var pct = Math.max(0, Math.min(100, rc.retainedPct));
    var pctText = pct.toFixed(1) + '%';
    $('raiseRetained').textContent = pctText;
    $('raiseRetained2').textContent = pctText;
    $('raiseNetBar').style.width = (rc.raiseAmount > 0 ? pct : 0) + '%';
    $('raiseTaxBar').style.width = (rc.raiseAmount > 0 ? 100 - pct : 0) + '%';

    $('raiseNetAmount').textContent = signedWon(rc.netAnnualIncrease);
    $('raiseTaxAmount').textContent = signedWon(rc.insuranceIncrease + rc.taxIncrease);

    $('rGrossBefore').textContent = E.formatWon(Math.round(before.gross));
    $('rGrossAfter').textContent = E.formatWon(Math.round(after.gross));
    $('rGrossDiff').textContent = '+' + E.formatWon(Math.round(rc.nominalAnnual));

    $('rInsBefore').textContent = E.formatWon(Math.round(before.deductions.insuranceAnnual));
    $('rInsAfter').textContent = E.formatWon(Math.round(after.deductions.insuranceAnnual));
    $('rInsDiff').textContent = signedWon(rc.insuranceIncrease);

    $('rTaxBefore').textContent = E.formatWon(Math.round(before.totalIncomeTax));
    $('rTaxAfter').textContent = E.formatWon(Math.round(after.totalIncomeTax));
    $('rTaxDiff').textContent = signedWon(rc.taxIncrease);

    $('rNetBefore').textContent = E.formatWon(Math.round(before.netAnnual));
    $('rNetAfter').textContent = E.formatWon(Math.round(after.netAnnual));
    $('rNetDiff').textContent = signedWon(rc.netAnnualIncrease);

    $('rNetMBefore').textContent = E.formatWon(Math.round(before.netMonthly));
    $('rNetMAfter').textContent = E.formatWon(Math.round(after.netMonthly));
    $('rNetMDiff').textContent = signedWon(rc.netMonthlyIncrease);
  }

  function renderAll() {
    var gross = state.gross;
    var net = E.estimateNet(gross);
    var lr = E.laborRates(gross, state.weeklyHours);
    var workdayHours = lr.workdayHours;
    lastWorkdayHours = workdayHours > 0 && workdayHours <= 24 ? workdayHours : 8;
    var grossMode = state.mode === 'gross';
    $('modeGross').setAttribute('aria-pressed', grossMode ? 'true' : 'false');
    $('modeNet').setAttribute('aria-pressed', grossMode ? 'false' : 'true');
    $('grossField').classList.toggle('is-hidden', !grossMode);
    $('netField').classList.toggle('is-hidden', grossMode);

    if (grossMode) {
      var gText = gross ? E.formatInt(gross) : '';
      if ($('grossInput').value !== gText) $('grossInput').value = gText;
      $('salaryHelper').innerHTML =
        gross > 0
          ? '월 실수령 약 <strong>' +
            E.formatWon(Math.round(net.netMonthly)) +
            '</strong> · 4대보험·세금 간이 추정'
          : '연봉을 입력하면 모든 렌즈가 바로 바뀝니다';
    } else {
      var nText = state.netInput ? E.formatInt(state.netInput) : '';
      if ($('netInput').value !== nText) $('netInput').value = nText;
      $('salaryHelper').innerHTML =
        state.netInput > 0
          ? '역산 세전 연봉 약 <strong>' +
            E.formatManwon(gross) +
            '</strong> (' +
            E.formatWon(gross) +
            ') · 간이 추정'
          : '월 실수령액을 입력하면 세전 연봉을 역산합니다';
    }

    // presets
    var activePreset = null;
    var presetIds = Object.keys(PRESETS);
    for (var i = 0; i < presetIds.length; i++) {
      var pid = presetIds[i];
      if (PRESETS[pid].gross === gross && PRESETS[pid].weeklyHours === state.weeklyHours) {
        activePreset = pid;
      }
    }
    var presetBtns = document.querySelectorAll('.preset');
    for (var p = 0; p < presetBtns.length; p++) {
      presetBtns[p].setAttribute('aria-pressed', presetBtns[p].getAttribute('data-preset') === activePreset ? 'true' : 'false');
    }

    // weekly hours
    $('weeklyOut').textContent = Math.round(state.weeklyHours) + '시간';
    $('workdayOut').textContent = trimNum(workdayHours);
    $('annualHoursOut').textContent = E.formatInt(lr.annualWorkHours);
    fillRange($('weeklyHours'), state.weeklyHours, 10, 80);

    // context chips
    var headText = gross > 0 ? '세전 ' + E.formatManwon(gross) : '연봉을 입력하세요';
    $('ctx2').textContent = headText + ' · 주 ' + Math.round(state.weeklyHours) + '시간';
    $('ctx3').textContent = '월 실수령 ' + E.formatWon(Math.round(net.netMonthly)) + ' 기준';
    $('ctx4').textContent = '세전 ' + E.formatManwon(gross) + ' → ' + E.formatManwon(gross + RAISE_AMOUNT);

    // counter panel
    $('rateSec').textContent = E.formatWonDecimals(lr.perSecond);
    $('rateMin').textContent = '₩' + E.formatInt(lr.perMinute);
    $('rateHour').textContent = '₩' + E.formatInt(lr.perHour);
    $('rateDay').textContent = '₩' + E.formatInt(lr.perWorkday);
    $('rateDayHours').textContent = trimNum(workdayHours) + 'h';
    $('counterPerSecInline').textContent = E.formatWonDecimals(lr.perSecond);
    $('coffeeEta').textContent = E.formatDuration(
      E.secondsForAmount(DAILY_REFERENCE, lr.perSecond),
      workdayHours
    ).primary;
    $('rateSr').textContent =
      '초당 ' +
      E.formatInt(lr.perSecond) +
      '원, 시간당 ' +
      E.formatInt(lr.perHour) +
      '원씩 실시간으로 쌓입니다. 시간이 지나며 바뀌는 숫자는 반복 낭독하지 않습니다.';

    // ticker
    $('tkSec').textContent = E.formatWonDecimals(lr.perSecond);
    $('tkMin').textContent = '₩' + E.formatInt(lr.perMinute);
    $('tkHour').textContent = '₩' + E.formatInt(lr.perHour);
    $('tkDay').textContent = '₩' + E.formatInt(lr.perWorkday);
    $('tkCoffee').textContent = $('coffeeEta').textContent;
    $('tkNet').textContent = E.formatWon(Math.round(net.netMonthly));
    $('tkPhone').textContent = E.formatDuration(
      E.secondsForAmount(1500000, lr.perSecond),
      workdayHours
    ).primary;

    $('pcCoffee').textContent = $('coffeeEta').textContent;
    $('pcDelivery').textContent = E.formatDuration(
      E.secondsForAmount(22000, lr.perSecond),
      workdayHours
    ).primary;
    $('pcPhone').textContent = $('tkPhone').textContent;

    syncCounterRate(lr.perSecond);

    renderPriceRows(lr);

    // habit controls
    var rText = state.ratePct.toFixed(1) + '%';
    $('rateOut').textContent = rText;
    fillRange($('rateRange'), state.ratePct, 0, 10);
    renderHabit(net);

    renderRaise();

    // share text
    $('sharePreview').textContent = E.buildShareText({
      gross: gross,
      weeklyHours: state.weeklyHours,
      dailySpend: state.dailySpend,
      ratePct: state.ratePct
    });
  }

  /* ------------------------------------------------------------------ bind */

  function bindEvents() {
    $('modeGross').addEventListener('click', function () {
      if (state.mode === 'gross') return;
      state.mode = 'gross';
      $('grossInput').value = state.gross ? E.formatInt(state.gross) : '';
      renderAll();
    });
    $('modeNet').addEventListener('click', function () {
      if (state.mode === 'net') return;
      var monthly = E.estimateNet(state.gross).netMonthly;
      state.netInput = Math.round(monthly / 10000) * 10000;
      $('netInput').value = state.netInput ? E.formatInt(state.netInput) : '';
      state.mode = 'net';
      renderAll();
    });

    bindMoneyInput($('grossInput'), 12, function (value) {
      state.mode = 'gross';
      state.gross = value;
      renderAll();
    });

    bindMoneyInput($('netInput'), 12, function (value) {
      state.mode = 'net';
      state.netInput = value;
      state.gross = E.grossFromNetMonthly(value);
      renderAll();
    });

    bindMoneyInput($('dailySpend'), 9, function (value) {
      state.dailySpend = value;
      renderAll();
    });

    bindMoneyInput($('customAmount'), 12, function (value) {
      state.customAmount = value;
      renderAll();
    });

    var presetBtns = document.querySelectorAll('.preset');
    for (var i = 0; i < presetBtns.length; i++) {
      presetBtns[i].addEventListener('click', function () {
        var id = this.getAttribute('data-preset');
        var preset = PRESETS[id];
        if (!preset) return;
        state.gross = preset.gross;
        state.weeklyHours = preset.weeklyHours;
        state.mode = 'gross';
        $('grossInput').value = E.formatInt(state.gross);
        $('weeklyHours').value = String(preset.weeklyHours);
        renderAll();
      });
    }

    $('weeklyHours').addEventListener('input', function () {
      state.weeklyHours = Number(this.value) || 0;
      renderAll();
    });

    $('rateRange').addEventListener('input', function () {
      state.ratePct = Number(this.value) || 0;
      renderAll();
    });

    var copyBtn = $('copyShare');
    var statusEl = $('copyStatus');
    var previewEl = $('sharePreview');
    var statusTimer = null;
    function setStatus(message) {
      statusEl.textContent = message;
      if (statusTimer) window.clearTimeout(statusTimer);
      statusTimer = window.setTimeout(function () {
        statusEl.textContent = '';
      }, 4000);
    }
    function fallbackCopy(text) {
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (err) {
        ok = false;
      }
      if (ok) setStatus('복사했습니다 — 클립보드에만 담겼어요.');
      else {
        try {
          var range = document.createRange();
          range.selectNodeContents(previewEl);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        } catch (e2) {
          /* selection fallback 실패 시 그대로 안내 */
        }
        setStatus('직접 복사해 주세요 — 위 문장을 길게 눌러 선택하세요.');
      }
    }
    copyBtn.addEventListener('click', function () {
      var text = previewEl.textContent || '';
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          function () {
            setStatus('복사했습니다 — 클립보드에만 담겼어요.');
          },
          function () {
            fallbackCopy(text);
          }
        );
      } else {
        fallbackCopy(text);
      }
    });
  }

  function init() {
    bindEvents();
    initCounter();
    renderAll();
    renderCounterFrame();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
