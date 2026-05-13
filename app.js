(function () {
  'use strict';

  const STORAGE_KEY = 'calorie-balance-static-state-v1';
  const KCAL_PER_KG = 7700;
  const ACTIVITY_FACTORS = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    athlete: 1.9,
  };

  const defaultState = {
    profile: {
      currentWeightKg: 82,
      heightCm: 178,
      age: 35,
      sex: 'male',
      activityLevel: 'moderate',
      bodyFatPercent: '',
      targetWeightKg: 78,
      targetDate: '',
    },
    entries: [],
  };

  const $ = (id) => document.getElementById(id);
  const today = () => new Date().toISOString().slice(0, 10);
  const numberOrNull = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const numberOrZero = (value) => numberOrNull(value) ?? 0;
  const formatCalories = (value) => value == null || Number.isNaN(value) ? '—' : `${Math.round(value).toLocaleString()} kcal`;
  const formatWeight = (value) => value == null || Number.isNaN(value) ? '—' : `${Number(value).toFixed(1)} kg`;
  const formatNumber = (value, digits = 1) => value == null || Number.isNaN(value) ? '—' : Number(value).toFixed(digits);

  function calculateNetCalories(consumed, burned) {
    return numberOrZero(consumed) - numberOrZero(burned);
  }

  function calculateBmi(weightKg, heightCm) {
    const weight = numberOrNull(weightKg);
    const heightM = numberOrNull(heightCm) / 100;
    if (!weight || !heightM || weight <= 0 || heightM <= 0) return null;
    return weight / (heightM * heightM);
  }

  function calculateMifflinStJeor({ weightKg, heightCm, age, sex }) {
    const weight = numberOrNull(weightKg);
    const height = numberOrNull(heightCm);
    const years = numberOrNull(age);
    if (!weight || !height || !years || weight <= 0 || height <= 0 || years <= 0) return null;
    return 10 * weight + 6.25 * height - 5 * years + (sex === 'female' ? -161 : 5);
  }

  function calculateKatchMcArdle({ weightKg, bodyFatPercent }) {
    const weight = numberOrNull(weightKg);
    const bodyFat = numberOrNull(bodyFatPercent);
    if (!weight || !bodyFat || weight <= 0 || bodyFat <= 0 || bodyFat >= 100) return null;
    const leanMassKg = weight * (1 - bodyFat / 100);
    return 370 + 21.6 * leanMassKg;
  }

  function calculateTdee(bmr, activityLevel) {
    const base = numberOrNull(bmr);
    const factor = ACTIVITY_FACTORS[activityLevel] || ACTIVITY_FACTORS.sedentary;
    return base && base > 0 ? base * factor : null;
  }

  function calculateWeightChangeKg(netCalories, days) {
    return (numberOrZero(netCalories) * numberOrZero(days)) / KCAL_PER_KG;
  }

  function estimateWeight(currentWeightKg, dailyNetCalories, days) {
    const weight = numberOrNull(currentWeightKg);
    return weight && weight > 0 ? weight + calculateWeightChangeKg(dailyNetCalories, days) : null;
  }

  function daysBetween(startDate, endDate) {
    if (!startDate || !endDate) return null;
    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return Math.ceil((end - start) / 86400000);
  }

  function maxDailyCaloriesToTarget({ currentWeightKg, targetWeightKg, targetDate, fromDate, tdee }) {
    const days = daysBetween(fromDate, targetDate);
    const current = numberOrNull(currentWeightKg);
    const target = numberOrNull(targetWeightKg);
    const maintenance = numberOrNull(tdee);
    if (!current || !target || !maintenance || !days || days <= 0) return null;
    return maintenance + ((target - current) * KCAL_PER_KG) / days;
  }

  function getSafetyWarnings({ currentWeightKg, targetWeightKg, targetDate, fromDate, tdee }) {
    const warnings = [];
    const maxCalories = maxDailyCaloriesToTarget({ currentWeightKg, targetWeightKg, targetDate, fromDate, tdee });
    const maintenance = numberOrNull(tdee);
    const current = numberOrNull(currentWeightKg);
    const target = numberOrNull(targetWeightKg);
    const days = daysBetween(fromDate, targetDate);
    if (maxCalories == null || !maintenance || !current || !target || !days) return warnings;

    const dailyDeficit = maintenance - maxCalories;
    const weeklyWeightLossPercent = ((current - target) / current / days) * 7 * 100;
    if (dailyDeficit > 1000) warnings.push('Target requires a deficit above 1000 kcal/day. Consider extending your target date.');
    if (weeklyWeightLossPercent > 1) warnings.push('Target requires losing more than 1% of body weight per week. Consider a more gradual goal.');
    return warnings;
  }

  function averageDailyNetCalories(entries) {
    if (!entries.length) return 0;
    return entries.reduce((sum, entry) => sum + calculateNetCalories(entry.caloriesConsumed, entry.caloriesBurned), 0) / entries.length;
  }

  function latestWeight(entries, profileWeight) {
    const weightedEntry = [...entries].sort((a, b) => b.date.localeCompare(a.date)).find((entry) => Number(entry.weightKg) > 0);
    return weightedEntry ? Number(weightedEntry.weightKg) : numberOrZero(profileWeight);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        profile: { ...defaultState.profile, ...(parsed.profile || {}) },
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
    } catch (error) {
      console.warn('Could not load saved calorie tracker state.', error);
      return structuredClone(defaultState);
    }
  }

  let state = loadState();

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getMetrics() {
    const currentWeight = latestWeight(state.entries, state.profile.currentWeightKg);
    const mifflin = calculateMifflinStJeor({ ...state.profile, weightKg: currentWeight });
    const katch = calculateKatchMcArdle({ weightKg: currentWeight, bodyFatPercent: state.profile.bodyFatPercent });
    const selectedBmr = katch ?? mifflin;
    const tdee = calculateTdee(selectedBmr, state.profile.activityLevel);
    const averageNet = averageDailyNetCalories(state.entries);
    return {
      currentWeight,
      bmi: calculateBmi(currentWeight, state.profile.heightCm),
      mifflin,
      katch,
      tdee,
      averageNet,
      oneWeek: estimateWeight(currentWeight, averageNet, 7),
      oneMonth: estimateWeight(currentWeight, averageNet, 30),
      oneYear: estimateWeight(currentWeight, averageNet, 365),
      maxCalories: maxDailyCaloriesToTarget({
        currentWeightKg: currentWeight,
        targetWeightKg: state.profile.targetWeightKg,
        targetDate: state.profile.targetDate,
        fromDate: today(),
        tdee,
      }),
      warnings: getSafetyWarnings({
        currentWeightKg: currentWeight,
        targetWeightKg: state.profile.targetWeightKg,
        targetDate: state.profile.targetDate,
        fromDate: today(),
        tdee,
      }),
    };
  }

  function renderProfileForm() {
    Object.entries(state.profile).forEach(([key, value]) => {
      const field = $(key);
      if (field) field.value = value ?? '';
    });
  }

  function renderDashboard() {
    const metrics = getMetrics();
    const latestEntry = [...state.entries].sort((a, b) => b.date.localeCompare(a.date))[0];
    const latestNet = latestEntry ? calculateNetCalories(latestEntry.caloriesConsumed, latestEntry.caloriesBurned) : null;

    $('latestNet').textContent = formatCalories(latestNet);
    $('latestNetDetail').textContent = latestEntry ? latestEntry.date : 'No entries yet';
    $('bmi').textContent = formatNumber(metrics.bmi, 1);
    $('mifflinBmr').textContent = formatCalories(metrics.mifflin);
    $('katchBmr').textContent = formatCalories(metrics.katch);
    $('katchDetail').textContent = metrics.katch ? 'Uses body fat percentage' : 'Add body fat % to enable';
    $('tdee').textContent = formatCalories(metrics.tdee);
    $('maxCalories').textContent = formatCalories(metrics.maxCalories);
    $('estimateWeek').textContent = formatWeight(metrics.oneWeek);
    $('estimateMonth').textContent = formatWeight(metrics.oneMonth);
    $('estimateYear').textContent = formatWeight(metrics.oneYear);

    const latestCard = $('latestNet').closest('.card');
    latestCard.classList.toggle('good', latestNet != null && latestNet <= 0);
    latestCard.classList.toggle('warn', latestNet != null && latestNet > 0);

    const warnings = $('warnings');
    warnings.hidden = metrics.warnings.length === 0;
    warnings.innerHTML = metrics.warnings.length ? `<strong>Safety warnings</strong><ul>${metrics.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>` : '';
  }

  function renderRecords() {
    const body = $('recordsBody');
    const sorted = [...state.entries].sort((a, b) => b.date.localeCompare(a.date));
    if (!sorted.length) {
      body.innerHTML = '<tr><td class="empty-row" colspan="6">No records yet. Add your first daily entry above.</td></tr>';
      return;
    }
    body.innerHTML = sorted.map((entry) => {
      const net = calculateNetCalories(entry.caloriesConsumed, entry.caloriesBurned);
      return `<tr>
        <td>${escapeHtml(entry.date)}</td>
        <td>${Number(entry.caloriesConsumed).toLocaleString()} kcal</td>
        <td>${Number(entry.caloriesBurned).toLocaleString()} kcal</td>
        <td class="${net <= 0 ? 'good-text' : 'warn-text'}">${net.toLocaleString()} kcal</td>
        <td>${entry.weightKg ? `${Number(entry.weightKg).toFixed(1)} kg` : '—'}</td>
        <td><button class="button button-ghost" type="button" data-delete="${escapeHtml(entry.date)}">Delete</button></td>
      </tr>`;
    }).join('');
  }

  function renderCharts() {
    const sorted = [...state.entries].sort((a, b) => a.date.localeCompare(b.date));
    const netPoints = sorted.map((entry) => ({ label: entry.date, value: calculateNetCalories(entry.caloriesConsumed, entry.caloriesBurned) }));
    const weightPoints = sorted.filter((entry) => Number(entry.weightKg) > 0).map((entry) => ({ label: entry.date, value: Number(entry.weightKg) }));
    $('netChart').innerHTML = createSvgChart(netPoints, '#2563eb', 'Daily net calories');
    $('weightChart').innerHTML = createSvgChart(weightPoints, '#16a34a', 'Body weight');
  }

  function createSvgChart(points, color, label) {
    if (points.length < 2) return '<div class="chart-empty">Add at least two matching records to see this chart.</div>';
    const width = 520;
    const height = 190;
    const pad = 28;
    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const coords = points.map((point, index) => {
      const x = pad + (index / (points.length - 1)) * (width - pad * 2);
      const y = height - pad - ((point.value - min) / span) * (height - pad * 2);
      return { ...point, x, y };
    });
    const path = coords.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    const circles = coords.map((point) => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4" fill="${color}"><title>${escapeHtml(point.label)}: ${point.value.toFixed(1)}</title></circle>`).join('');
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}">
      <line class="axis" x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}"></line>
      <line class="axis" x1="${pad}" y1="${pad}" x2="${pad}" y2="${height - pad}"></line>
      <text x="${pad}" y="18" fill="#64748b" font-size="12">${max.toFixed(1)}</text>
      <text x="${pad}" y="${height - 6}" fill="#64748b" font-size="12">${min.toFixed(1)}</text>
      <path d="${path}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>
      ${circles}
    </svg>`;
  }

  function render() {
    renderProfileForm();
    renderDashboard();
    renderRecords();
    renderCharts();
    $('exportCsv').disabled = state.entries.length === 0;
  }

  function handleProfileInput(event) {
    const field = event.target;
    if (!field.name) return;
    state.profile[field.name] = field.value;
    saveState();
    renderDashboard();
    renderCharts();
  }

  function handleEntrySubmit(event) {
    event.preventDefault();
    const entry = {
      date: $('entryDate').value,
      caloriesConsumed: Number($('caloriesConsumed').value),
      caloriesBurned: Number($('caloriesBurned').value),
      weightKg: $('entryWeightKg').value ? Number($('entryWeightKg').value) : '',
    };
    if (!entry.date) return;
    state.entries = state.entries.filter((item) => item.date !== entry.date).concat(entry);
    saveState();
    event.target.reset();
    $('entryDate').value = today();
    render();
  }

  function handleTableClick(event) {
    const date = event.target.getAttribute('data-delete');
    if (!date) return;
    state.entries = state.entries.filter((entry) => entry.date !== date);
    saveState();
    render();
  }

  function exportCsv() {
    const header = ['date', 'caloriesConsumed', 'caloriesBurned', 'netCalories', 'weightKg'];
    const rows = state.entries
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((entry) => [entry.date, entry.caloriesConsumed, entry.caloriesBurned, calculateNetCalories(entry.caloriesConsumed, entry.caloriesBurned), entry.weightKg || '']);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'calorie-balance-records.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  }

  function runCalculationTests() {
    console.assert(calculateNetCalories(2400, 2600) === -200, 'net calories should be consumed - burned');
    console.assert(Math.abs(calculateBmi(80, 180) - 24.691) < 0.01, 'BMI should use kg / m²');
    console.assert(Math.round(calculateMifflinStJeor({ weightKg: 80, heightCm: 180, age: 35, sex: 'male' })) === 1755, 'male Mifflin-St Jeor BMR');
    console.assert(Math.abs(calculateMifflinStJeor({ weightKg: 65, heightCm: 165, age: 35, sex: 'female' }) - 1345.25) < 0.01, 'female Mifflin-St Jeor BMR');
    console.assert(Math.abs(calculateKatchMcArdle({ weightKg: 80, bodyFatPercent: 20 }) - 1752.4) < 0.01, 'Katch-McArdle BMR');
    console.assert(Math.round(calculateTdee(1800, 'moderate')) === 2790, 'TDEE should multiply BMR by activity factor');
    console.assert(Math.abs(estimateWeight(80, -500, 7) - 79.545) < 0.001, 'weight estimate should use 7700 kcal/kg');
    console.assert(Math.abs(maxDailyCaloriesToTarget({ currentWeightKg: 80, targetWeightKg: 78, targetDate: '2026-02-01', fromDate: '2026-01-01', tdee: 2500 }) - 2003.226) < 0.01, 'target calories should account for target date');
    console.assert(getSafetyWarnings({ currentWeightKg: 100, targetWeightKg: 90, targetDate: '2026-02-01', fromDate: '2026-01-01', tdee: 2600 }).length === 2, 'aggressive target should trigger both safety warnings');
  }


  function registerServiceWorker() {
    if (typeof navigator === 'undefined' || typeof location === 'undefined' || !('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('./service-worker.js').catch((error) => {
      console.warn('Service worker registration failed.', error);
    });
  }

  function init() {
    runCalculationTests();
    registerServiceWorker();
    $('entryDate').value = today();
    $('profileForm').addEventListener('input', handleProfileInput);
    $('entryForm').addEventListener('submit', handleEntrySubmit);
    $('recordsBody').addEventListener('click', handleTableClick);
    $('exportCsv').addEventListener('click', exportCsv);
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.CalorieBalanceCalculations = {
    calculateNetCalories,
    calculateBmi,
    calculateMifflinStJeor,
    calculateKatchMcArdle,
    calculateTdee,
    estimateWeight,
    maxDailyCaloriesToTarget,
    getSafetyWarnings,
  };
}());
