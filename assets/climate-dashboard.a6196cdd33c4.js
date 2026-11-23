(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const base = new URL('data/', document.baseURI);
  let climateBase = base;
  let climateSource = 'era5';
  let crop = 'rubber';
  let catalogToken = 0;
  const sources = {
    era5: {label: 'ERA5-Land', note: 'ERA5-Land 为历史再分析，使用最近的 0.1° 格点，按各点当地日期统计。产区曲线沿用目录中的样本权重。'},
    ogimet: {label: 'Ogimet SYNOP', station: true, note: '各采样点匹配同国 75 公里内最近的可用台站。每日按截至 00:00 UTC 的过去 24 小时汇总。地区汇总沿用目录权重，并按参与统计的样本重新归一。',
      links: [['Ogimet 台站日报', 'https://www.ogimet.com/gsynres.phtml.en']]},
    'nasa-power': {label: 'NASA POWER', note: '0.5° × 0.625° 日度气象格点，按 UTC 日统计。产区采用 ERA5-Land 目录中的采样点和权重。',
      links: [['NASA POWER 日度数据', 'https://power.larc.nasa.gov/docs/services/api/temporal/daily/']]},
    'noaa-cpc': {label: 'NOAA CPC', note: 'NOAA PSL 提供的 CPC 0.5° 陆地格点分析。温度使用 06:00 UTC 至次日 06:00 UTC 的观测极值。降水沿用 CPC 原始日期，站网统计日界随国家而异。',
      links: [['NOAA PSL 气温', 'https://psl.noaa.gov/data/gridded/data.cpc.globaltemp.html'],
        ['NOAA PSL 降水', 'https://psl.noaa.gov/data/gridded/data.cpc.globalprecip.html']]},
    'noaa-ghcn': {label: 'NOAA GHCN-D', station: true,
      note: '同国 75 公里内按近期是否有记录、距离匹配台站。逐日数据保留 NOAA NCEI 的原始日期及各台站日界，剔除质量标记不合格的值。',
      links: [['NOAA NCEI 台站资料', 'https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily']]}
  };
  const metricNames = {
    tmean: '平均气温', tmax: '最高气温', tmin: '最低气温', precip: '降水量', rain_hours: '降水小时数',
    soil1: '浅层土壤湿度（0–7 cm）', soil2: '土壤湿度（7–28 cm）',
    soil3: '土壤湿度（28–100 cm）', soil4: '深层土壤湿度（100–289 cm）',
    vpd: '水汽压亏缺 VPD', vpd_high_hours: '高 VPD 小时数（>1.8 kPa）'
  };
  const metricUnits = {
    tmean: '°C', tmax: '°C', tmin: '°C', precip: 'mm', rain_hours: '小时',
    soil1: 'm³/m³', soil2: 'm³/m³', soil3: 'm³/m³', soil4: 'm³/m³', vpd: 'kPa', vpd_high_hours: '小时'
  };
  const modeNames = {
    daily: '日度', weekly: '完整自然周', rolling7: '7 日滚动', rolling15: '15 日滚动', yearly: '全年累计'
  };
  const cumulativeMetrics = new Set(['precip', 'rain_hours', 'vpd_high_hours']);
  const requiredRecordYears = 3;
  const metricModes = {
    precip: [['weekly', '完整自然周总量'], ['rolling15', '15 日滚动累计'], ['yearly', '全年累计'], ['daily', '日度总量']],
    rain_hours: [['weekly', '完整自然周总量'], ['rolling15', '15 日滚动累计'], ['yearly', '全年累计']],
    tmean: [['rolling7', '7 日滚动平均'], ['daily', '日度平均']], tmax: [['daily', '日度']], tmin: [['daily', '日度']],
    soil1: [['daily', '日度']], soil2: [['daily', '日度']], soil3: [['daily', '日度']], soil4: [['daily', '日度']],
    vpd_high_hours: [['rolling15', '15 日滚动累计'], ['yearly', '全年累计']]
  };
  const mutedPalette = ['#b0b7bf', '#d39e40', '#6b91c6', '#5ca988', '#c4775f', '#aaa2bb', '#7fa5c1', '#b99072'];
  const els = {
    section: $('climate-section'), status: $('climate-load-status'), generated: $('climate-generated'),
    source: $('climate-source'), sourceNote: $('climate-source-note'), galleryCaption: $('climate-gallery-caption'),
    coverageList: $('climate-source-coverage-list'),
    crop: $('climate-crop'), country: $('climate-country'), scale: $('climate-scale'), macro: $('climate-macroregion'), search: $('climate-region-search'), region: $('climate-region'),
    metric: $('climate-metric'), mode: $('climate-aggregation'), regionHead: $('climate-region-head'),
    regionTitle: $('climate-region-title'), regionSubtitle: $('climate-region-subtitle'),
    regionType: $('climate-region-type'), quality: $('climate-quality-badge'),
    signals: $('climate-signal-row'), auto: $('climate-auto-reading'), autoText: $('climate-auto-reading-text'),
    chartCard: $('climate-chart-card'), chart: $('climate-chart'),
    chartTitle: $('climate-chart-title'), chartSubtitle: $('climate-chart-subtitle'),
    chartLegend: $('climate-chart-legend'), chartCaption: $('climate-chart-caption'),
    details: $('climate-detail-grid'), percentile: $('climate-percentile-detail'),
    coverage: $('climate-coverage-detail'), gallerySection: $('climate-gallery-section'), gallery: $('climate-gallery'),
    galleryTitle: $('climate-gallery-title'), gallerySummary: $('climate-gallery-summary'), galleryLegend: $('climate-gallery-legend')
  };
  const metricOptions = [...els.metric.options].map(({value, textContent}) => [value, textContent]);
  const scaleOptions = [...els.scale.options].map(({value, textContent}) => [value, textContent]);
  const sourceLabels = new Map([...els.source.options].map(({value, textContent}) => [value, textContent]));
  let catalog = null;
  let selectedRegion = null;
  let selectedSeries = null;
  let selectedToken = 0;
  let chartVersion = 0;
  let timeGalleryVersion = 0;
  let galleryVersion = 0;
  let galleryObserver = null;
  let galleryQueue = Promise.resolve();
  const seriesCache = new Map();
  const seriesInflight = new Map();
  const climateIndexes = new Map();
  const countryNames = new Map();

  function currentYear() {
    return Number(new Intl.DateTimeFormat('en', {timeZone: 'Asia/Shanghai', year: 'numeric'}).format(new Date()));
  }
  function referenceEnd() {
    return Math.min(catalog?.source?.reference_years?.[1] ?? (climateSource === 'era5' ? 2025 : 0), currentYear() - 1);
  }
  function displayName(region) { return region.name || region.name_zh || region.name_original || region.id; }
  function isGroupScale() { return els.scale.value === 'country' || els.scale.value === 'subregion'; }
  function modeChoices(metric, scope = activeScope()) {
    const choices = metricModes[metric] || [['daily', '日度']];
    return metric ? choices.filter(([mode]) => scope.some(region => region.metric_modes?.[metric]?.includes(mode))) : [];
  }
  function populateModes(preferred = els.mode.value, scope = activeScope()) {
    const modes = modeChoices(els.metric.value, scope);
    const choices = isGroupScale() && modes.length ? [['__all_modes', '全部显示'], ...modes] : modes;
    els.mode.replaceChildren(...choices.map(([value, label]) => option(value, label)));
    els.mode.disabled = !choices.length;
    els.mode.value = choices.some(([value]) => value === preferred) ? preferred : choices[0]?.[0] || '';
  }
  function populateMetrics(scope, preferred = els.metric.value, preferredMode = els.mode.value) {
    const choices = scope.length ? metricOptions.filter(([metric]) => modeChoices(metric, scope).length) : [];
    els.metric.replaceChildren(...choices.map(([value, label]) => option(value, label)));
    els.metric.disabled = !choices.length;
    els.metric.value = choices.some(([value]) => value === preferred) ? preferred : choices[0]?.[0] || '';
    populateModes(preferredMode, scope);
  }
  function countryGroups(iso3, type) {
    return (catalog?.groups || []).filter(group => group.country_iso3 === iso3 && group.type === type &&
      !(Array.isArray(group.region_ids) && group.region_ids.length === 0));
  }
  function inMacroRegion(region, group) {
    return group.region_ids?.includes(region.id) || region.macroregion_id === group.id || region.group_ids?.includes(group.id);
  }
  function populateMacroRegions(preferred = '') {
    const country = els.country.value;
    const regions = countryRegions(country).filter(hasRecentSeries);
    const groups = els.scale.value === 'country' ? [] : countryGroups(country, 'subnational').filter(group =>
      els.scale.value === 'subregion' ? hasRecentSeries(group) : regions.some(region => inMacroRegion(region, group)));
    els.macro.replaceChildren(option('', '全部区域'), ...groups.map(group => option(group.id, displayName(group))));
    if (groups.some(group => group.id === preferred)) els.macro.value = preferred;
    els.macro.disabled = !groups.length;
  }
  function regionReference(region) {
    const record = crop === 'rubber' ? (tapping?.regions || []).find(item => item.id === region.id) : null;
    return region.reference || record?.reference || {};
  }
  function productionTons(region) {
    const value = region.reference_annual_production_tons ?? region.production_tons ?? regionReference(region).production_tons;
    return value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function sortRegions(regions) {
    return [...regions].sort((a, b) => {
      const av = productionTons(a), bv = productionTons(b);
      if (av !== null || bv !== null) return (bv ?? -1) - (av ?? -1) || displayName(a).localeCompare(displayName(b), 'zh-CN');
      return displayName(a).localeCompare(displayName(b), 'zh-CN');
    });
  }
  function isGallery() { return els.scale.value === 'region' && els.region.value === '__all'; }
  function hasSeries(region) { return Boolean(region.series_file); }
  function qualifyingModes(entity) {
    const current = currentYear();
    const requiredYears = Array.from({length: requiredRecordYears}, (_, offset) => current - offset);
    const measures = Object.entries(entity.metric_mode_years || {}).map(([metric, modes]) => [
      metric, Object.keys(modes).filter(mode => metricModes[metric]?.some(([value]) => value === mode) &&
        requiredYears.every(year => modes[mode].includes(year)))
    ]);
    return Object.fromEntries(measures.filter(([, modes]) => modes.length));
  }
  function withRecentModes(entity) { return {...entity, metric_modes: qualifyingModes(entity)}; }
  function hasRecentSeries(entity) { return hasSeries(entity) && Object.keys(entity.metric_modes).length > 0; }
  function matchesMeasure(region) {
    const modes = region.metric_modes?.[els.metric.value] || [];
    return els.mode.value === '__all_modes' ? modes.length > 0 : modes.includes(els.mode.value);
  }

  function setStatus(message, error = false) {
    els.status.textContent = message;
    els.status.classList.toggle('is-error', error);
  }
  function fmtDate(value) {
    if (!value) return '—';
    const parts = String(value).slice(0, 10).split('-');
    return parts.length === 3 ? `${parts[0]}年${parts[1]}月${parts[2]}日` : String(value);
  }
  function fmtTimestamp(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', year: 'numeric',
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).format(date)
      + ' 中国标准时间';
  }
  function fmt(value, metric, mode = 'daily') {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    const digits = metric.startsWith('soil') ? 3 : metric === 'vpd' ? 2 : 1;
    const unit = metricUnits[metric] || '';
    const suffix = mode === 'yearly' && !cumulativeMetrics.has(metric) ? '年内均值' : '';
    return `${Number(value).toFixed(digits)} ${unit}${suffix ? ` · ${suffix}` : ''}`;
  }
  function option(value, label) {
    const node = document.createElement('option');
    node.value = value;
    node.textContent = label;
    return node;
  }
  function clearSelection(message) {
    ++chartVersion;
    clearTimeGallery();
    selectedSeries = null;
    els.percentile.textContent = '暂无可用序列，无法计算历史同期分位。';
    els.regionHead.hidden = true;
    els.signals.hidden = true;
    els.auto.hidden = true;
    els.chartCard.hidden = true;
    els.details.hidden = true;
    if (els.chart.data && window.Plotly) Plotly.purge(els.chart);
    if (message) setStatus(message);
  }
  function countryRegions(iso3) {
    return (catalog?.regions || []).filter(region => region.country_iso3 === iso3);
  }
  function countryEntities(iso3, scale = els.scale.value, macroId = els.macro.value) {
    const macro = macroId ? countryGroups(iso3, 'subnational').find(group => group.id === macroId) : null;
    if (scale === 'region') return countryRegions(iso3).filter(region => !macro || inMacroRegion(region, macro));
    if (scale === 'country') return countryGroups(iso3, 'country');
    return macro ? [macro] : countryGroups(iso3, 'subnational');
  }
  function visibleEntities() {
    const term = els.search.value.trim().toLocaleLowerCase();
    const regions = countryEntities(els.country.value).filter(region => hasRecentSeries(region) && (!term ||
      [displayName(region), region.name_original, region.id].filter(Boolean).join(' ').toLocaleLowerCase().includes(term)));
    return els.scale.value === 'region' ? sortRegions(regions) : regions;
  }
  function activeScope() {
    const entities = visibleEntities();
    return isGallery() ? entities : entities.filter(region => region.id === els.region.value);
  }
  function countryCoverage(countries, regions, groups, isAvailable) {
    const counts = new Map();
    for (const region of regions.filter(isAvailable))
      counts.set(region.country_iso3, (counts.get(region.country_iso3) || 0) + 1);
    for (const group of groups.filter(isAvailable))
      if (!counts.has(group.country_iso3)) counts.set(group.country_iso3, 0);
    return countries.flatMap(country => {
      const iso3 = country.iso3 || country.country_iso3;
      return counts.has(iso3) ? [{iso3, name: country.name || country.name_zh || iso3, count: counts.get(iso3)}] : [];
    });
  }
  function populateCountries(selection = {}) {
    els.country.replaceChildren();
    for (const country of catalog.countries || []) {
      const iso3 = country.iso3 || country.country_iso3;
      if (!iso3) continue;
      countryNames.set(iso3, country.name || country.name_zh || iso3);
    }
    for (const {iso3, name, count} of countryCoverage(catalog.countries, catalog.regions, catalog.groups, hasRecentSeries))
      els.country.append(option(iso3, count ? `${name} · ${count} 区` : name));
    for (const entry of document.getElementById('risk-country')?.options || []) {
      const riskCountry = (tapping?.countries || []).find(item => item.country_iso3 === entry.value);
      if (riskCountry?.label) entry.textContent = riskCountry.label;
      else if (countryNames.has(entry.value)) entry.textContent = countryNames.get(entry.value);
    }
    els.country.disabled = !els.country.options.length;
    els.search.disabled = !els.country.options.length;
    const preferred = [...els.country.options].find(entry => entry.value === 'THA') || els.country.options[0];
    els.country.value = [...els.country.options].some(entry => entry.value === selection.country)
      ? selection.country : (preferred?.value || els.country.options[0]?.value || '');
    populateScales(selection.scale || 'region');
    populateMacroRegions(selection.macro);
    if (els.search.value && !visibleEntities().length) els.search.value = '';
    populateRegions(selection.region, selection.metric, selection.mode);
  }
  function populateScales(preferred = els.scale.value) {
    const choices = scaleOptions.filter(([scale]) => countryEntities(els.country.value, scale, '').some(hasRecentSeries));
    els.scale.replaceChildren(...choices.map(([value, label]) => option(value, label)));
    els.scale.disabled = !choices.length;
    els.scale.value = choices.some(([value]) => value === preferred) ? preferred
      : choices.find(([value]) => value === 'region')?.[0] || choices[0]?.[0] || '';
  }
  function populateRegions(preferredId = '', preferredMetric, preferredMode) {
    els.search.placeholder = els.scale.value === 'region' ? '中文名或原文名' : '搜索国别或大区样本';
    const regions = visibleEntities();
    const preferred = regions.find(region => region.id === preferredId) || (isGroupScale() ? regions[0] : null);
    populateMetrics(preferred ? [preferred] : regions, preferredMetric, preferredMode);
    populateRegionOptions(regions, preferred?.id ?? '__all');
    if (els.region.value) {
      void selectRegion(els.region.value);
      return;
    }
    ++selectedToken;
    selectedRegion = null;
    clearGallery();
    clearSelection(els.country.options.length ? '没有符合筛选条件的产区。'
      : `所选数据源暂无此品种中连续近 ${requiredRecordYears} 年有记录的国家或地区。`);
  }
  function populateRegionOptions(regions = visibleEntities(), preferredId = els.region.value) {
    const choices = regions.filter(matchesMeasure);
    els.region.replaceChildren();
    if (els.scale.value === 'region' && choices.length) els.region.append(option('__all', `全部显示 · ${choices.length} 个产区`));
    for (const region of choices) {
      const label = region.name_original && region.name_zh && !region.name
        ? `${displayName(region)} · ${region.name_original}` : displayName(region);
      els.region.append(option(region.id, label));
    }
    els.region.disabled = !els.region.options.length;
    if ([...els.region.options].some(entry => entry.value === preferredId)) els.region.value = preferredId;
  }
  function aggregationLabel(value) {
    return ({representative_point: '代表格点诊断', weighted_diagnostic: '加权诊断',
      equal_weight_diagnostic: '等权诊断', harvest_area_weighted_diagnostic: '已采样地区收割面积加权诊断',
      sampled_regions_equal_diagnostic: '已采样地区等权诊断', pending_download: '已选点 · 历史下载中', no_point: '暂无格点'})[value] || '诊断数据';
  }
  function weightBasisLabel(value) {
    return ({
      reference_annual_production_tons: '参考年产量加权',
      selected_model_cell_rubber_area_share: '模型选中格点橡胶面积份额',
      source_point_weights_or_equal_diagnostic: '来源点位权重；缺失时等权诊断',
      unique_sample_points_equal_weight_not_area: '去重采样格点等权（非面积）',
      no_point: '无格点',
      equal_points_no_source_weight: '无来源权重时格点等权',
      equal_sampled_regions_no_complete_harvest_area: '可割面积不完整，已采样地区等权',
      model_or_polygon_selected_cell_share: '模型或多边形选中格点份额',
      user_workbook_F_harvestable_area_ha_unverified: '工作簿 F 列可割面积（未核验）',
      within_region_weight_from_source_links: '来源关联的产区内格点权重',
      selected_model_cell_oil_palm_area_share: '模型选中格点油棕面积份额',
      mapped_oil_palm_area: '已采样产区的模型油棕面积（非产量权重）'
    })[value] || (value ? '其他暂定权重口径' : '未注明');
  }
  function qualityText(value) {
    const items = Array.isArray(value) ? value.filter(Boolean) : (typeof value === 'string' ? [value] : []);
    const notes = [];
    for (const item of items) {
      const raw = String(item).trim();
      const englishStart = raw.search(/\s(?=[A-Z][a-z]{2,}(?:\s|-))/);
      const chinese = (englishStart >= 0 ? raw.slice(0, englishStart) : raw).trim();
      if (chinese) notes.push(chinese);
      if (/circa.?2020|2020.*model|2006.*rubber/i.test(raw)) notes.push('胶园图层主要反映约 2020 年的模型分类，不能追溯证明 2006 年胶园位置。');
      if (/under.detect|small positive patch|sparse non.exhaustive/i.test(raw)) notes.push('阳性格点样本可能偏稀疏，不能推算整区胶园面积或产量。');
      if (/large overmap/i.test(raw)) notes.push('来源图层可能高估胶园面积，需要复核。');
      if (/low mapped.rubber|outside strict initial.download area screen/i.test(raw)) notes.push('来源图层的区域覆盖较低，点位代表性需谨慎。');
      if (/2017 admin bounds|older boundary/i.test(raw)) notes.push('行政边界资料版本较旧。');
      if (/not necessarily its centre/i.test(raw)) notes.push('模型阳性多边形可能只与格点相交，不一定包含格点中心。');
      if (/unverified.*workbook|workbook.*unverified/i.test(raw)) notes.push('工作簿中的参考面积尚未独立核验。');
      if (/license not stated|reuse.*rights unconfirmed/i.test(raw)) notes.push('来源图层的再使用许可尚待核实。');
    }
    return [...new Set(notes)].join(' ');
  }
  function showRegionMeta(region, series) {
    const cov = series?.coverage || region.coverage || {};
    const isGroup = region.type === 'country' || region.type === 'subnational';
    const displayName = region.name || region.name_zh || region.name_original || region.id;
    els.regionHead.hidden = false;
    els.regionTitle.textContent = displayName;
    els.regionSubtitle.textContent = isGroup
      ? `${countryNames.get(region.country_iso3) || region.country_iso3} · 已采样地区历史气候诊断 · ${region.type === 'country' ? '国别样本' : '大区样本'}`
      : `${countryNames.get(region.country_iso3) || region.country_iso3} · ${region.name_original || region.id} · ${region.admin_level || '候选产区'}`;
    els.regionType.textContent = isGroup ? '样本范围历史气候' : '产区代表格点历史气候';
    els.quality.textContent = aggregationLabel(region.aggregation);
    els.quality.classList.add('is-provisional');
    if (climateSource !== 'era5') {
      els.regionType.textContent = isGroup ? '样本范围历史气候' : sources[climateSource].station ? '产区参考台站' : '产区格点历史气候';
      els.quality.textContent = sources[climateSource].label;
      const units = isGroup ? '产区' : '采样点';
      const stations = region.stations || [];
      const stationText = stations.slice(0, 5).map(info =>
        `${info.name}（${info.id}，${info.distance_km.toFixed(1)} km）`).join('、');
      const metricText = Object.entries(region.metric_members || {}).map(([metric, count]) =>
        `${metricNames[metric]} ${count}/${region.total_members}`).join(' · ');
      els.coverage.textContent = [
        `日期范围 ${fmtDate(cov.first_date)}—${fmtDate(cov.last_complete_date)}`,
        `至少一项指标有效 ${cov.complete_days} 天 · 区间内无有效值 ${cov.missing_days} 天`,
        `各指标参与统计的${units}数  ${metricText}`,
        stations.length ? `参考台站 ${stations.length} 个（距离为到匹配采样点）  ${stationText}${stations.length > 5 ? ' 等' : ''}` : '',
        sources[climateSource].note
      ].filter(Boolean).join('\n');
      return;
    }
    const pointCount = region.point_ids?.length ?? series?.point_ids?.length ?? 0;
    const coverageText = [
      `完整日期：${fmtDate(cov.first_date)}—${fmtDate(cov.last_complete_date)}。`,
      isGroup ? `已采样候选产区：${region.region_ids?.length ?? series?.region_ids?.length ?? 0} 个；有效完整日：${cov.complete_days ?? '—'}；缺失日：${cov.missing_days ?? '—'}。`
        : `关联气候格点：${pointCount} 个；有效完整日：${cov.complete_days ?? '—'}；缺失日：${cov.missing_days ?? '—'}。`,
      `聚合口径：${aggregationLabel(region.aggregation)}${region.weight_basis ? `（${weightBasisLabel(region.weight_basis)}）` : ''}。`,
      region.weight_coverage != null ? `已采样地区的工作簿参考权重覆盖：${typeof region.weight_coverage === 'number' ? `${Math.round(region.weight_coverage * 100)}%` : region.weight_coverage}；不是胶园地理覆盖率。` : '',
      qualityText(region.quality_warning || series?.quality_warning),
      region.overlaps_region_ids?.length ? `与 ${region.overlaps_region_ids.length} 个目录地区范围重叠，不能将其结果直接相加。` : ''
    ].filter(Boolean).join('\n');
    els.coverage.textContent = coverageText;
  }
  function metricIndex(series, metric) {
    return (series.columns || []).indexOf(metric);
  }
  function rowsByYear(series, metric) {
    const col = metricIndex(series, metric);
    if (col < 0) return new Map();
    const years = new Map();
    for (const row of series.daily || []) {
      const date = row[0];
      if (typeof date !== 'string' || date.length < 10) continue;
      const value = row[col];
      const number = value === null || value === undefined || value === '' ? null : Number(value);
      const year = Number(date.slice(0, 4));
      if (!years.has(year)) years.set(year, []);
      years.get(year).push({date, mmdd: date.slice(5, 10), ordinal: Date.parse(`${date}T00:00:00Z`) / 86400000,
        value: Number.isFinite(number) ? number : null});
    }
    for (const entries of years.values()) entries.sort((a, b) => a.ordinal - b.ordinal);
    return years;
  }
  function transform(entries, metric, mode) {
    if (mode === 'daily') return entries.map(entry => ({...entry}));
    const sumMode = cumulativeMetrics.has(metric);
    if (mode === 'rolling7' || mode === 'rolling15' || mode === 'weekly') {
      const output = [];
      const length = mode === 'rolling15' ? 15 : 7;
      for (let i = 0; i < entries.length; i++) {
        const end = entries[i];
        if (mode === 'weekly' && new Date(end.ordinal * 86400000).getUTCDay() !== 0) continue;
        const window = entries.slice(Math.max(0, i - length + 1), i + 1);
        const complete = window.length === length && window.every((entry, j) => entry.value !== null &&
          (j === 0 || entry.ordinal - window[j - 1].ordinal === 1));
        output.push({...end, value: complete ? window.reduce((total, entry) => total + entry.value, 0) / (sumMode ? 1 : length) : null});
      }
      return output;
    }
    let total = 0;
    let count = 0;
    let invalid = entries[0]?.mmdd !== '01-01';
    let previous = null;
    return entries.map(entry => {
      if (previous !== null && entry.ordinal - previous !== 1) invalid = true;
      if (entry.value === null) invalid = true;
      previous = entry.ordinal;
      if (!invalid) { total += entry.value; count += 1; }
      return {...entry, value: invalid ? null : total / (sumMode ? 1 : count)};
    });
  }
  function quantile(values, p) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const n = (sorted.length - 1) * p;
    const low = Math.floor(n);
    return sorted[low] + (sorted[Math.ceil(n)] - sorted[low]) * (n - low);
  }
  function seasonBand(series, metric, mode, transformed, years) {
    if (mode === 'weekly') return null;
    const labels = [...new Set([...transformed.values()].flat().map(entry => entry.mmdd))].sort();
    const refEnd = referenceEnd();
    const byDay = new Map();
    for (const year of years) {
      if (year > refEnd) continue;
      for (const entry of transformed.get(year) || []) {
        if (entry.value === null) continue;
        if (!byDay.has(entry.mmdd)) byDay.set(entry.mmdd, []);
        byDay.get(entry.mmdd).push(entry.value);
      }
    }
    return {labels, p25: labels.map(key => byDay.get(key)?.length >= 5 ? quantile(byDay.get(key), .25) : null),
      p75: labels.map(key => byDay.get(key)?.length >= 5 ? quantile(byDay.get(key), .75) : null)};
  }
  function latestValid(entries) {
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i].value !== null) return entries[i];
    return null;
  }
  function isoWeek(date) {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
    const start = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
    return Math.ceil((((day - start) / 86400000) + 1) / 7);
  }
  function percentileContext(series, metric, mode, transformed, years, latest) {
    if (!latest) return {label: '暂无完整数据', note: '当前序列无有效观测。'};
    let values = [];
    let basis = '';
    const refEnd = referenceEnd();
    for (const year of years) {
      if (year > refEnd) continue;
      const entries = transformed.get(year) || [];
      const targetOrdinal = Date.parse(`2000-${latest.mmdd}T00:00:00Z`) / 86400000;
      const matches = entries.filter(entry => entry.value !== null && (mode === 'weekly'
        ? Math.abs(Date.parse(`2000-${entry.mmdd}T00:00:00Z`) / 86400000 - targetOrdinal) <= 3
        : entry.mmdd === latest.mmdd));
      if (matches.length) values.push(matches.reduce((sum, entry) => sum + entry.value, 0) / matches.length);
    }
    basis = mode === 'weekly' ? '相同月日前后 3 天的完整自然周' : '相同月日';
    if (values.length < 5) return {label: '历史样本不足', sample: values.length, note: `${basis}只有 ${values.length} 年有效汇总值。`};
    const rank = Math.round(100 * (values.filter(value => value < latest.value).length +
      .5 * values.filter(value => value === latest.value).length) / values.length);
    return {label: `约 P${rank}`, rank, sample: values.length,
      note: `${basis}的 ${values.length} 年有效${modeNames[mode]}值比较；P25 ${fmt(quantile(values, .25), metric)}，P75 ${fmt(quantile(values, .75), metric)}。`};
  }
  function dailyRowLookup(series) {
    const rows = new Map();
    for (const row of series.daily || []) {
      // Duplicate days are not seven independent complete days.
      if (rows.has(row[0])) rows.set(row[0], null);
      else rows.set(row[0], row);
    }
    return rows;
  }
  function sevenDayWindow(series, metric, endDate, rows = dailyRowLookup(series)) {
    const index = metricIndex(series, metric);
    const end = Date.parse(`${endDate}T00:00:00Z`);
    if (index < 0 || !Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== endDate) return null;
    const hoursIndex = metricIndex(series, 'hours'), expectedIndex = metricIndex(series, 'expected_hours');
    const values = [];
    for (let offset = 6; offset >= 0; offset--) {
      const day = new Date(end - offset * 86400000).toISOString().slice(0, 10);
      const row = rows.get(day);
      if (!row || row[index] === null || row[index] === undefined || row[index] === '' || !Number.isFinite(Number(row[index]))) return null;
      if (hoursIndex >= 0 && expectedIndex >= 0 &&
        (!(Number(row[expectedIndex]) > 0) || Number(row[hoursIndex]) !== Number(row[expectedIndex]))) return null;
      values.push(Number(row[index]));
    }
    const total = values.reduce((sum, value) => sum + value, 0);
    return {date: endDate, mmdd: endDate.slice(5), startDate: new Date(end - 6 * 86400000).toISOString().slice(0, 10),
      value: total / (cumulativeMetrics.has(metric) ? 1 : 7)};
  }
  function sevenDayComparison(series, metric, endDate = series.coverage?.last_complete_date, rows = dailyRowLookup(series)) {
    const latest = sevenDayWindow(series, metric, endDate, rows);
    const endingYear = Number(String(endDate).slice(0, 4));
    // Exclude the window's own year too when an older snapshot is displayed.
    const referenceFirst = catalog?.source?.reference_years?.[0] ?? currentYear();
    const referenceLast = Math.min(referenceEnd(), endingYear - 1);
    const values = [];
    if (Number.isFinite(endingYear)) {
      for (let year = referenceFirst; year <= referenceLast; year++) {
        const window = sevenDayWindow(series, metric, `${year}-${String(endDate).slice(5)}`, rows);
        if (window) values.push(window.value);
      }
    }
    const rank = latest && values.length >= 5
      ? Math.round(100 * (values.filter(value => value < latest.value).length +
        .5 * values.filter(value => value === latest.value).length) / values.length) : null;
    return {latest, sample: values.length, referenceFirst, referenceLast, rank,
      median: values.length >= 5 ? quantile(values, .5) : null};
  }
  function signalsFor(series) {
    const lastDate = series.coverage?.last_complete_date;
    const rows = dailyRowLookup(series);
    const defs = [
      ['近 7 日降雨', 'precip', 'mm'],
      ['近 7 日平均最高温', 'tmax', '°C'],
      ['近 7 日平均浅层土壤湿度', 'soil1', 'm³/m³'],
      ['近 7 日平均 VPD', 'vpd', 'kPa']
    ].filter(([, metric]) => metricIndex(series, metric) >= 0);
    els.signals.replaceChildren();
    for (const [label, metric, unit] of defs) {
      const comparison = sevenDayComparison(series, metric, lastDate, rows);
      const latest = comparison.latest;
      const card = document.createElement('div');
      card.className = 'climate-signal';
      const heading = document.createElement('span'); heading.textContent = label;
      const value = document.createElement('strong'); value.textContent = latest ? `${latest.value.toFixed(metric === 'soil1' ? 3 : metric === 'vpd' ? 2 : 1)} ${unit}` : '—';
      const percentile = document.createElement('span'); percentile.className = 'climate-signal-percentile';
      percentile.textContent = comparison.rank !== null ? `历史同期约 P${comparison.rank} · ${comparison.sample} 个有效历史年份`
        : `${latest ? '历史样本不足' : '当前窗口不完整'} · ${comparison.sample} 个有效历史年份`;
      percentile.title = '与历年相同月日截至的连续 7 日窗口比较，至少需要 5 个有效历史样本。';
      const note = document.createElement('small'); note.textContent = `${fmtDate(lastDate)}止 · ${latest ? '7 个完整日' : '窗口不完整'}`;
      card.append(heading, value, percentile, note);
      els.signals.append(card);
    }
    els.signals.hidden = !defs.length;
  }
  function rollingComparison(series, metric) {
    const comparison = sevenDayComparison(series, metric);
    return comparison.latest ? comparison : null;
  }
  function matchingRiskRecord() {
    if (!tapping || !selectedRegion) return null;
    if (selectedRegion.type === 'country')
      return (tapping.countries || []).find(item => item.group_id === selectedRegion.id ||
        item.country_iso3 === selectedRegion.country_iso3);
    if (selectedRegion.type === 'subnational')
      return (tapping.groups || []).find(item => item.group_id === selectedRegion.id);
    return (tapping.regions || []).find(item => item.id === selectedRegion.id);
  }
  function renderAutoReading() {
    if (!selectedSeries || !selectedRegion) { els.auto.hidden = true; return; }
    const cov = selectedSeries.coverage || {};
    const rain = rollingComparison(selectedSeries, 'precip');
    const temp = rollingComparison(selectedSeries, 'tmean');
    const isEra5 = climateSource === 'era5';
    const parts = [`${sources[climateSource].label} 日值截至 ${fmtDate(cov.last_complete_date)}。`];
    if (metricIndex(selectedSeries, 'precip') >= 0) parts.push(rain && rain.rank !== null
      ? `近 7 日累计降水 ${fmt(rain.latest.value, 'precip')}，在 ${rain.sample} 年相同月日的 7 日窗口中约处 P${rain.rank}。`
      : '近 7 日降水历史比较所需的连续日或同期样本不足。');
    if (metricIndex(selectedSeries, 'tmean') >= 0) parts.push(temp && temp.median !== null
      ? `近 7 日平均气温 ${fmt(temp.latest.value, 'tmean')}，比历史同期中位数${temp.latest.value >= temp.median ? '高' : '低'} ${Math.abs(temp.latest.value - temp.median).toFixed(1)} °C。`
      : '近 7 日气温历史比较所需的连续日或同期样本不足。');
    const riskRecord = isEra5 && crop === 'rubber' ? matchingRiskRecord() : null;
    const riskDay = latestDay(riskRecord);
    if (riskDay) {
      if (riskRecord.tapping_rule && riskDay.expected_window_hours === 5) {
        const result = riskRecord.region_ids
          ? `已评估样本中无法割胶的比例为 ${pct(riskDay.adverse_share)}`
          : ({low:'无雨，可割胶', high:'有雨，无法割胶'}[riskDay.risk_level] || '数据不足');
        parts.push(`${fmtDate(riskDay.date)} 北京时间 19:00–24:00 的割胶天气评估为${result}。`);
      } else {
        parts.push(`历史天气不利条件等级：${riskLevel(riskDay.risk_level)[0]}（${fmtDate(riskDay.date)}，不利条件占比 ${pct(riskDay.adverse_share)}）；并非实际停割，详见“割胶天气评估”栏目。`);
      }
      if (selectedRegion.weight_basis && riskDay.weight_basis && selectedRegion.weight_basis !== riskDay.weight_basis)
        parts.push('本页气候曲线与割胶不利条件使用不同的样本权重口径，数值不能直接相减或视作同一国别覆盖率。');
    } else if (isEra5 && crop === 'rubber') {
      parts.push('割胶不利天气等级尚未导出或此范围没有可匹配的结果。');
    }
    if (cov.missing_days > 0) parts.push(isEra5
      ? `全序列有 ${cov.missing_days} 个不完整日，异常时期可逐项核对小时覆盖与现场天气。`
      : `该日期范围内有 ${cov.missing_days} 天缺少全部指标，图中按缺测断线。`);
    els.autoText.textContent = parts.join('\n');
    els.auto.hidden = false;
  }
  function transformedYears(rawYears, metric, mode) {
    return new Map([...rawYears].map(([year, entries]) => {
      const needsPrevious = mode === 'rolling7' || mode === 'rolling15' || mode === 'weekly';
      const previous = needsPrevious ? (rawYears.get(year - 1) || []).slice(-14) : [];
      return [year, transform([...previous, ...entries], metric, mode).filter(entry => Number(entry.date.slice(0, 4)) === year)];
    }));
  }
  function measureLabel(metric, mode) {
    const label = metricModes[metric]?.find(([value]) => value === mode)?.[1];
    if (label) return label;
    return mode === 'yearly' ? '全年累计' : mode === 'daily' ? '日度' :
      mode === 'weekly' ? '完整自然周总量' : `${modeNames[mode]}${cumulativeMetrics.has(metric) ? '累计' : '平均'}`;
  }
  function seasonYearStyles(mode, current) {
    const recent = [
      {year: current, color: '#FF0000', width: 3, symbol: 'square', fill: '#FFF2CC', border: '#ED7D31'},
      {year: current - 1, color: '#000000', width: 2.35, symbol: 'circle', fill: '#E7E6E6', border: '#000000'}
    ];
    if (mode === 'daily') {
      return [...recent,
        {year: current - 2, color: '#4472C4', width: 1.55},
        {year: current - 3, color: '#7030A0', width: 1.55},
        {year: current - 4, color: '#70AD47', width: 1.55}
      ];
    }
    return [
      ...recent,
      {year: 2016, color: '#0000FF', width: 2.35, symbol: 'circle', fill: '#DAE3F3', border: '#0000FF'},
      {year: 2015, color: '#8B00FF', width: 2.35, symbol: 'circle', fill: '#E6D7FF', border: '#9900FF'}
    ];
  }
  function figureFor(series, metric, mode) {
    const rawYears = rowsByYear(series, metric);
    const years = [...rawYears.keys()].sort((a, b) => a - b);
    if (!years.length) return null;
    const current = currentYear();
    const transformed = transformedYears(rawYears, metric, mode);
    const latest = latestValid(transformed.get(current) || []);
    const band = seasonBand(series, metric, mode, transformed, years);
    const context = percentileContext(series, metric, mode, transformed, years, latest);
    const traces = [];
    if (band?.p25.some(value => value !== null) && band?.p75.some(value => value !== null)) {
      const x = band.labels.map(day => `2000-${day}`);
      traces.push({type: 'scatter', mode: 'lines', x, y: band.p75, line: {width: 0},
        hoverinfo: 'skip', showlegend: false});
      traces.push({type: 'scatter', mode: 'lines', x, y: band.p25, fill: 'tonexty',
        fillcolor: 'rgba(125,130,138,.26)', line: {width: 0}, name: '历史 P25—P75', showlegend: false, hoverinfo: 'skip'});
    }
    const emphasis = seasonYearStyles(mode, current).filter(({year}) =>
      transformed.get(year)?.some(entry => entry.value !== null));
    const highlighted = new Set(emphasis.map(style => style.year));
    const daily = mode === 'daily';
    const mutedYears = years.filter(year => year <= current && !highlighted.has(year) && (daily || year >= 2015));
    for (const year of mutedYears) {
      const entries = transformed.get(year);
      if (!entries.some(entry => entry.value !== null)) continue;
      traces.push({type: 'scatter', mode: 'lines', x: entries.map(entry => `2000-${entry.mmdd}`),
        y: entries.map(entry => entry.value), name: String(year), showlegend: false,
        opacity: daily ? .32 : .58,
        line: {color: mutedPalette[((year - 2017) % mutedPalette.length + mutedPalette.length) % mutedPalette.length],
          width: daily ? .9 : 1.2},
        hovertemplate: `${year} %{x|%m-%d}<br>%{y:.2f} ${metricUnits[metric]}<extra></extra>`});
    }
    for (const {year, color, width, symbol, fill, border} of [...emphasis].reverse()) {
      const entries = transformed.get(year);
      const trace = {type: 'scatter', mode: symbol ? 'lines+markers' : 'lines', x: entries.map(entry => `2000-${entry.mmdd}`),
        y: entries.map(entry => entry.value), name: String(year), showlegend: false,
        line: {color, width}, hovertemplate: `${year} %{x|%m-%d}<br>%{y:.2f} ${metricUnits[metric]}<extra></extra>`};
      if (symbol) trace.marker = {symbol, size: mode === 'weekly' ? 6 : 4.2, color: fill, line: {color: border, width: 1.25}};
      traces.push(trace);
    }
    const title = `${metricNames[metric]}：${measureLabel(metric, mode)}`;
    const layout = {
      title: {text: `${title}<br><sup>当前历史分位点：${context.rank ?? '样本不足'}${context.rank != null ? '%' : ''} · 截至 ${latest?.mmdd || '—'} · 历史样本 ${context.sample ?? 0} 年</sup>`,
        x: .02, xanchor: 'left', font: {size: 16}},
      height: 355, autosize: true, margin: {l: 50, r: 15, t: 70, b: 42},
      paper_bgcolor: '#fff', plot_bgcolor: '#fff', hovermode: 'x unified',
      font: {family: 'Arial, Microsoft YaHei, sans-serif', color: '#20262e', size: 11}, showlegend: false,
      xaxis: {type: 'date', range: ['2000-01-01', '2000-12-31'], tickformat: '%m月', dtick: 'M2',
        showgrid: false, linecolor: '#cbd3d9', rangeslider: {visible: false}},
      yaxis: {title: {text: metricUnits[metric]}, gridcolor: '#edf0f2', rangemode: cumulativeMetrics.has(metric) ? 'tozero' : 'normal'}
    };
    return traces.length ? {traces, layout, context, latest, title, emphasis} : null;
  }

  const plotOptions = {displaylogo: false, responsive: true, scrollZoom: false, modeBarButtonsToRemove: ['lasso2d', 'select2d']};
  function chartCaptionFor(metric, mode) {
    const basis = climateSource === 'era5'
      ? metric === 'tmin' ? '取当地完整日的逐小时气温最低值，汇总沿用产区权重。' : ''
      : sources[climateSource].note;
    const method = mode === 'weekly'
      ? '完整自然周在周日绘点，按相同月日前后 3 天内的历年完整周计算分位。'
      : '同月日有至少 5 个历史年份的有效值时，绘制 P25—P75 灰带。';
    return basis + method;
  }
  function ensureTimeGallery() {
    if (els.timeGallerySection) return;
    const section = document.createElement('div'); section.id = 'climate-time-gallery-section';
    section.className = 'climate-gallery-section climate-time-gallery-section'; section.hidden = true;
    const heading = document.createElement('div'); heading.className = 'climate-gallery-heading';
    const text = document.createElement('div');
    const title = document.createElement('h3'); title.id = 'climate-time-gallery-title';
    const summary = document.createElement('p'); summary.id = 'climate-time-gallery-summary';
    text.append(title, summary);
    heading.append(text);
    const grid = document.createElement('div'); grid.id = 'climate-time-gallery';
    grid.className = 'climate-gallery climate-time-gallery'; grid.setAttribute('aria-live', 'polite');
    section.append(heading, grid); els.chartCard.after(section);
    Object.assign(els, {timeGallerySection: section, timeGallery: grid, timeGalleryTitle: title,
      timeGallerySummary: summary});
  }
  function clearTimeGallery() {
    ++timeGalleryVersion;
    if (!els.timeGallerySection) return;
    for (const plot of els.timeGallery.querySelectorAll('.climate-gallery-chart'))
      if (plot.data && window.Plotly) Plotly.purge(plot);
    els.timeGallery.replaceChildren(); els.timeGallerySection.hidden = true;
  }
  async function renderTimeGallery() {
    ensureTimeGallery();
    const version = timeGalleryVersion, metric = els.metric.value;
    const series = selectedSeries, region = selectedRegion;
    const choices = modeChoices(metric, [region]);
    els.chartCard.hidden = true;
    if (els.chart.data && window.Plotly) Plotly.purge(els.chart);
    els.timeGalleryTitle.textContent = `${displayName(region)} · ${metricNames[metric]} · 全部时间口径`;
    els.timeGallerySummary.textContent = `${sources[climateSource].label} · ${choices.length} 种时间口径 · 日值至 ${fmtDate(series.coverage?.last_complete_date)}`;
    els.timeGallerySection.hidden = false;
    els.percentile.textContent = '各图注明对应时间口径的历史同期位置。';
    els.details.hidden = false;
    let rendered = 0;
    for (const [mode, label] of choices) {
      if (version !== timeGalleryVersion || els.section.hidden) return;
      const card = document.createElement('article'); card.className = 'climate-gallery-card climate-time-gallery-card'; card.dataset.mode = mode;
      const title = document.createElement('h4'); title.textContent = `${metricNames[metric]} · ${label}`;
      const heading = document.createElement('div'); heading.className = 'climate-chart-heading';
      const legend = document.createElement('div'); legend.className = 'climate-gallery-legend';
      legend.setAttribute('aria-label', '季节图线条说明'); legend.hidden = true;
      heading.append(title, legend);
      const plot = document.createElement('div'); plot.className = 'climate-gallery-chart';
      plot.setAttribute('aria-label', `${displayName(region)} ${metricNames[metric]} ${label}季节图`);
      const reading = document.createElement('p'); reading.className = 'climate-gallery-reading';
      const caption = document.createElement('p'); caption.className = 'climate-chart-caption'; caption.textContent = chartCaptionFor(metric, mode);
      card.append(heading, plot, reading, caption); els.timeGallery.append(card);
      try {
        const figure = figureFor(series, metric, mode);
        if (!figure || !window.Plotly) throw new Error('所选口径暂无有效数据或图表库未加载');
        await Plotly.newPlot(plot, figure.traces, figure.layout, plotOptions);
        if (version !== timeGalleryVersion || !card.isConnected) { Plotly.purge(plot); return; }
        updateSeasonLegend(legend, {years: new Map(), band: false}, figure);
        reading.textContent = figure.latest
          ? `${fmtDate(figure.latest.date)}：${fmt(figure.latest.value, metric, mode)} · 历史位置 ${figure.context.label}`
          : `历史序列截至 ${fmtDate(series.coverage?.last_complete_date)}；尚无 ${currentYear()} 年此口径的完整值。`;
        reading.title = figure.context.note; rendered++;
      } catch (error) {
        if (version !== timeGalleryVersion || !card.isConnected) return;
        plot.textContent = `图表暂未显示：${error.message}。`; plot.classList.add('is-empty');
      }
    }
    if (version === timeGalleryVersion)
      setStatus(`已显示 ${displayName(region)} 的 ${metricNames[metric]} · ${rendered}/${choices.length} 种时间口径。`, rendered === 0);
  }
  async function loadSeries(region) {
    if (!region.series_file) throw new Error('尚未导出此地区的气候序列');
    const key = new URL(region.series_file.replace(/^\/+/, ''), climateBase).href;
    if (seriesCache.has(key)) {
      const value = seriesCache.get(key); seriesCache.delete(key); seriesCache.set(key, value); return value;
    }
    if (seriesInflight.has(key)) return seriesInflight.get(key);
    const request = (async () => {
      const response = await fetch(key, {cache: 'no-store'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const series = await response.json();
      if (series.schema_version !== 1 || !Array.isArray(series.daily) || !Array.isArray(series.columns))
        throw new Error('地区序列格式不符合 schema v1');
      seriesCache.set(key, series);
      while (seriesCache.size > 6) seriesCache.delete(seriesCache.keys().next().value);
      return series;
    })();
    seriesInflight.set(key, request);
    try { return await request; } finally { seriesInflight.delete(key); }
  }
  function clearGallery() {
    ++galleryVersion;
    galleryObserver?.disconnect();
    for (const node of els.gallery.querySelectorAll('.climate-gallery-chart')) if (node.data && window.Plotly) Plotly.purge(node);
    els.gallery.replaceChildren();
    els.gallerySection.hidden = true;
  }
  function productionCaption(region, scopeRegions) {
    const tons = productionTons(region);
    if (tons === null) return '暂无参考产量 · 产量未公布地区按名称排序';
    const year = region.production_reference_year || regionReference(region).year;
    const countryTotal = countryRegions(region.country_iso3).reduce((sum, item) => sum + (productionTons(item) ?? 0), 0);
    const groupTotal = scopeRegions.reduce((sum, item) => sum + (productionTons(item) ?? 0), 0);
    const countryShare = region.production_share_country ?? (crop === 'rubber' && countryTotal > 0 ? tons / countryTotal : null);
    const groupShare = region.production_share_group ?? (groupTotal > 0 ? tons / groupTotal : null);
    const countryBasis = region.production_share_basis === 'Hainan_reference_total' ||
      regionReference(region).production_share_basis === 'Hainan_reference_total'
      ? '海南参考产量占比' : '国别参考产量占比';
    const basis = crop === 'palm' ? (region.production_basis === 'FFB' ? '鲜果串' : region.production_basis === 'CPO' ? '毛棕榈油（加工地）' : '') : '';
    return [`${year || '参考年'}${basis}产量 ${(tons / 10000).toFixed(2)} 万吨`,
      countryShare !== null ? `${countryBasis} ${(countryShare * 100).toFixed(2)}%` : '',
      els.macro.value && groupShare !== null ? `本区域占比 ${(groupShare * 100).toFixed(2)}%` : ''].filter(Boolean).join(' · ');
  }
  function updateSeasonLegend(container, legend, figure) {
    legend.band ||= figure.traces.some(trace => trace.fill === 'tonexty');
    for (const {year, color} of figure.emphasis) legend.years.set(year, color);
    renderSeasonLegend(container, legend);
  }
  function renderSeasonLegend(container, {years, band}) {
    const keys = band ? [['历史 P25—P75', 'rgba(125,130,138,.26)', 'band']] : [];
    for (const [year, color] of [...years].sort(([first], [second]) => second - first))
      keys.push([String(year), color]);
    container.hidden = !keys.length;
    renderLegend(container, keys);
  }
  function renderLegend(container, keys) {
    container.replaceChildren();
    for (const [label, color, style] of keys) {
      const key = document.createElement('span'), swatch = document.createElement('i');
      swatch.style.setProperty('--key-color', color); if (style) swatch.className = style;
      key.append(swatch, document.createTextNode(label)); container.append(key);
    }
  }
  async function drawGalleryCard(card, region, version, metric, mode, legend) {
    if (version !== galleryVersion || els.section.hidden) return;
    const plot = card.querySelector('.climate-gallery-chart'), reading = card.querySelector('.climate-gallery-reading');
    plot.textContent = '正在读取本地气候序列…';
    try {
      const series = await loadSeries(region);
      if (version !== galleryVersion || !card.isConnected || els.section.hidden) return;
      const figure = figureFor(series, metric, mode);
      if (!figure || !figure.traces.some(trace => trace.y?.some(value => value !== null)))
        throw new Error(`序列中没有 ${metricNames[metric]} 的有效值`);
      plot.replaceChildren();
      await Plotly.newPlot(plot, figure.traces, figure.layout, plotOptions);
      if (version !== galleryVersion || !card.isConnected) { Plotly.purge(plot); return; }
      updateSeasonLegend(els.galleryLegend, legend, figure);
      reading.textContent = figure.latest
        ? `${fmtDate(figure.latest.date)}：${fmt(figure.latest.value, metric, mode)} · 历史位置 ${figure.context.label}`
        : `历史序列截至 ${fmtDate(series.coverage?.last_complete_date)}；尚无 ${currentYear()} 年此指标完整值。`;
      reading.title = figure.context.note;
    } catch (error) {
      if (version !== galleryVersion || !card.isConnected) return;
      plot.textContent = `图表暂未显示：${error.message}。`; plot.classList.add('is-empty');
      reading.textContent = '请核对当地序列导出状态及所选指标。';
    }
  }
  async function renderGallery() {
    if (!catalog || !isGallery()) return;
    ++selectedToken; selectedRegion = null; selectedSeries = null;
    clearSelection(); clearGallery();
    if (els.section.hidden) { setStatus('目录已就绪。打开“产区气候图”后加载当前区域的全部季节图。'); return; }
    const version = galleryVersion, metric = els.metric.value, mode = els.mode.value;
    const scopeRegions = countryEntities(els.country.value, 'region');
    const regions = visibleEntities().filter(matchesMeasure);
    const macro = countryGroups(els.country.value, 'subnational').find(group => group.id === els.macro.value);
    const productionCount = regions.filter(region => productionTons(region) !== null).length;
    const heading = macro ? displayName(macro) : countryNames.get(els.country.value);
    els.galleryTitle.textContent = metric ? `${heading} · ${metricNames[metric]} · ${measureLabel(metric, mode)}` : heading;
    els.gallerySummary.textContent = `当前口径有 ${regions.length} 个产区可出图。${productionCount
      ? ` ${productionCount} 个有${crop === 'palm' ? '官方' : '工作簿'}参考产量，按产量占比从高到低排列；其余列在后方。`
      : ' 尚无可比较的完整参考产量，暂按产区名称排列。'}`;
    const legend = {years: new Map(), band: false};
    renderSeasonLegend(els.galleryLegend, legend); els.gallerySection.hidden = false;
    els.galleryCaption.textContent = metric ? `${chartCaptionFor(metric, mode)}图表随滚动加载，点击产区名称查看详情。` : '';
    galleryObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        galleryObserver.unobserve(entry.target);
        const region = regions.find(item => item.id === entry.target.dataset.regionId);
        if (!region) continue;
        galleryQueue = galleryQueue.catch(() => {}).then(() => drawGalleryCard(entry.target, region, version, metric, mode, legend));
      }
    }, {rootMargin: '350px 0px'}) : null;
    for (const [index, region] of regions.entries()) {
      const card = document.createElement('article'); card.className = 'climate-gallery-card'; card.dataset.regionId = region.id;
      const head = document.createElement('div'); head.className = 'climate-gallery-card-head';
      const name = document.createElement('button'); name.className = 'climate-gallery-name'; name.type = 'button';
      name.textContent = `${index + 1}. ${displayName(region)}`;
      name.addEventListener('click', () => { els.region.value = region.id; changeRegion(); });
      const quality = document.createElement('span'); quality.className = 'climate-gallery-point';
      quality.textContent = climateSource === 'era5' ? `${region.point_ids?.length ?? 0} 个格点`
        : sources[climateSource].station ? `${region.stations?.length ?? 0} 个参考台站`
        : `${region.metric_members?.[metric] ?? 0}/${region.point_ids?.length ?? 0} 个采样点`;
      head.append(name, quality);
      const production = document.createElement('p'); production.className = 'climate-gallery-production';
      production.textContent = productionCaption(region, scopeRegions);
      const plot = document.createElement('div'); plot.className = 'climate-gallery-chart';
      plot.textContent = '滚动到此处加载季节图…'; plot.setAttribute('aria-label', `${displayName(region)} ${metricNames[metric] || ''}季节图`);
      const reading = document.createElement('p'); reading.className = 'climate-gallery-reading';
      reading.textContent = climateSource === 'era5'
        ? `当地日期 · ${aggregationLabel(region.aggregation)} · ${region.timezone || '按当地时区'}`
        : sources[climateSource].label;
      card.append(head, production, plot, reading); els.gallery.append(card);
      if (galleryObserver) galleryObserver.observe(card);
      else galleryQueue = galleryQueue.catch(() => {}).then(() => drawGalleryCard(card, region, version, metric, mode, legend));
    }
    setStatus(`已列出 ${regions.length} 个产区，图表按页面可见范围加载。`);
  }
  async function renderChart() {
    if (isGallery()) { void renderGallery(); return; }
    clearTimeGallery();
    if (!selectedSeries || els.section.hidden) return;
    const version = ++chartVersion;
    const metric = els.metric.value, mode = els.mode.value;
    if (isGroupScale() && mode === '__all_modes') { await renderTimeGallery(); return; }
    const figure = figureFor(selectedSeries, metric, mode);
    if (!figure || !window.Plotly) { els.chartCard.hidden = true; setStatus('所选指标暂无有效数据或图表库未加载。', true); return; }
    els.chartTitle.textContent = figure.title;
    els.chartSubtitle.textContent = `${displayName(selectedRegion)} · 以每年相同月日对齐 · 数据至 ${fmtDate(selectedSeries.coverage?.last_complete_date)}`;
    updateSeasonLegend(els.chartLegend, {years: new Map(), band: false}, figure);
    els.chartCaption.textContent = chartCaptionFor(metric, mode);
    els.chartCard.hidden = false;
    try {
      await Plotly.react(els.chart, figure.traces, figure.layout, plotOptions);
      if (version !== chartVersion) return;
      const {context, latest} = figure;
      els.percentile.textContent = latest
        ? `${fmtDate(latest.date)}：${fmt(latest.value, metric, mode)}；历史位置 ${context.label}。\n${context.note}`
        : context.note;
      els.details.hidden = false;
      setStatus(`已显示 ${selectedRegion.name || selectedRegion.name_zh || selectedRegion.name_original} 的 ${metricNames[metric]} · ${measureLabel(metric, mode)}。`);
    } catch (error) {
      if (version === chartVersion) setStatus(`图表绘制失败：${error.message}`, true);
    }
  }
  async function selectRegion(id) {
    if (id === '__all') { void renderGallery(); return; }
    clearGallery();
    const token = ++selectedToken;
    selectedRegion = activeScope()[0] || null;
    if (!selectedRegion) { clearSelection('未找到所选产区。'); return; }
    showRegionMeta(selectedRegion, null);
    if (els.section.hidden) {
      clearSelection('地区目录已就绪。打开“产区气候图”后读取所选序列。');
      els.regionHead.hidden = false;
      return;
    }
    clearSelection(`正在读取 ${displayName(selectedRegion)} 的日度序列…`);
    els.regionHead.hidden = false;
    try {
      const series = await loadSeries(selectedRegion);
      if (token !== selectedToken) return;
      if (series.schema_version !== 1 || !Array.isArray(series.daily) || !Array.isArray(series.columns))
        throw new Error('地区序列格式不符合 schema v1');
      selectedSeries = series;
      showRegionMeta(selectedRegion, series);
      signalsFor(series);
      renderAutoReading();
      void renderChart();
      if (els.section.hidden) setStatus('地区数据已就绪。点击“产区气候图”查看季节图。');
    } catch (error) {
      if (token === selectedToken) {
        selectedSeries = null;
        els.signals.hidden = true;
        els.chartCard.hidden = true;
        setStatus(`地区数据暂不可用：${error.message}`, true);
      }
    }
  }
  async function fetchClimateIndex(url) {
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  function climateDirectory(source, variety = crop) {
    if (source === 'era5') return variety === 'palm' ? new URL('palm/', base) : base;
    return new URL(`climate-sources/${source}/${variety}/`, base);
  }
  function loadClimateIndex(source, variety) {
    const url = new URL('index.json', climateDirectory(source, variety)).href;
    if (!climateIndexes.has(url)) {
      const request = fetchClimateIndex(url).catch(error => { climateIndexes.delete(url); throw error; });
      climateIndexes.set(url, request);
    }
    return climateIndexes.get(url);
  }
  function latestSeriesDate(entities) {
    return entities.reduce((latest, entity) => {
      const day = entity.coverage?.last_complete_date;
      return hasSeries(entity) && day > latest ? day : latest;
    }, '');
  }
  function updateSourceSummary(variety) {
    const geography = loadClimateIndex('era5', variety);
    const summary = document.createDocumentFragment();
    for (const entry of els.source.options) {
      const name = sourceLabels.get(entry.value);
      entry.textContent = name;
      entry.removeAttribute('title');
      const source = entry.value;
      const data = loadClimateIndex(source, variety);
      void data.then(index => {
        if (variety !== crop) return;
        const entities = source === 'era5' ? (index.regions || []) : Object.values(index.entities || {});
        const latest = latestSeriesDate(entities);
        if (latest) {
          const [, month, day] = latest.split('-');
          entry.textContent = `${name}：更新至${Number(month)}月${Number(day)}日`;
        } else {
          entry.textContent = `${name}：暂无有效日期`;
        }
        entry.title = entry.textContent;
      }).catch(() => {
        if (variety === crop) {
          entry.textContent = `${name}：日期暂不可用`;
          entry.title = entry.textContent;
        }
      });
      if (source === 'era5') continue;
      const row = document.createElement('div');
      const heading = document.createElement('dt');
      heading.textContent = name;
      const coverage = document.createElement('dd');
      coverage.textContent = '正在读取覆盖范围…';
      row.append(heading, coverage);
      summary.append(row);
      void Promise.all([geography, data]).then(([geo, index]) => {
        if (index.schema_version !== 1 || !index.entities) throw new Error('Invalid source index');
        const eligible = entry => {
          const series = index.entities[entry.id];
          return series && hasRecentSeries(withRecentModes(series));
        };
        const countries = countryCoverage(geo.countries, geo.regions, geo.groups || [], eligible);
        coverage.textContent = countries.length && countries.length === geo.countries.length ? '全部包含'
          : countries.map(({name}) => name).join('、') || '暂无符合近 3 年条件的国家';
      }).catch(() => { coverage.textContent = '覆盖范围暂不可用'; });
    }
    els.coverageList.replaceChildren(summary);
  }
  async function initClimate(selection = {}) {
    const token = ++catalogToken;
    const requestedSource = climateSource;
    const requestedCrop = crop;
    const {label, note, links} = sources[requestedSource];
    els.sourceNote.textContent = note;
    for (const [name, url] of links || []) {
      const link = document.createElement('a');
      link.textContent = name; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      els.sourceNote.append(' ', link);
    }
    try {
      const geo = loadClimateIndex('era5', requestedCrop);
      const overlay = requestedSource === 'era5' ? null
        : loadClimateIndex(requestedSource, requestedCrop);
      const [geography, extra] = await Promise.all([geo, overlay]);
      if (token !== catalogToken) return;
      if (geography.schema_version !== 1 || !Array.isArray(geography.regions) || !Array.isArray(geography.countries))
        throw new Error('数据目录格式不符合 schema v1');
      const data = {...geography};
      if (requestedSource !== 'era5') {
        if (extra.schema_version !== 1 || !extra.entities) throw new Error('来源目录格式不符合 schema v1');
        const attach = entity => ({
          ...entity, series_file: null, coverage: null, metric_mode_years: null, ...extra.entities[entity.id]
        });
        data.regions = data.regions.map(attach);
        data.groups = (data.groups || []).map(attach);
        data.source = {dataset: label, reference_years: extra.reference_years};
      }
      const latest = latestSeriesDate(data.regions);
      catalog = {...data, regions: data.regions.map(withRecentModes), groups: (data.groups || []).map(withRecentModes)};
      $('climate-region-count').textContent = String(data.regions.length);
      $('climate-series-count').textContent = String(catalog.regions.filter(hasRecentSeries).length);
      $('climate-baseline-years').textContent = [...new Set(data.source?.reference_years || [])].join('–') || '—';
      $('climate-latest-label').textContent = requestedSource === 'era5' ? '最新完整日' : '最新有效日';
      $('climate-latest-date').textContent = latest || '—';
      els.generated.textContent = requestedSource !== 'era5'
        ? `${label} · 最新有效日 ${latest || '—'}`
        : `目录生成 ${fmtTimestamp(data.generated_utc)} · ${data.source?.dataset || label}`;
      populateCountries(selection);
    } catch (error) {
      if (token !== catalogToken) return;
      els.generated.textContent = '本地数据目录尚未就绪';
      setStatus(`无法读取 ${label} 的${crop === 'palm' ? '油棕' : '橡胶'}数据目录（${error.message}）。`, true);
    }
  }
  function changeClimateCatalog(keepScope) {
    const selection = {metric: els.metric.value, mode: els.mode.value};
    if (keepScope) Object.assign(selection, {country: els.country.value, scale: els.scale.value,
      macro: els.macro.value, region: els.region.value});
    else els.search.value = '';
    const previousCrop = crop;
    crop = els.crop.value === 'palm' ? 'palm' : 'rubber';
    climateSource = els.source.value;
    const rubberForecast = els.section.querySelector('.forecast-panel');
    if (rubberForecast) rubberForecast.style.display = crop === 'palm' || climateSource !== 'era5' ? 'none' : '';
    climateBase = climateDirectory(climateSource);
    ++selectedToken; ++chartVersion; ++timeGalleryVersion;
    catalog = null; selectedRegion = null; selectedSeries = null;
    clearGallery(); clearSelection('正在读取数据目录…');
    for (const field of [els.country, els.scale, els.macro, els.region, els.search, els.metric, els.mode]) field.disabled = true;
    for (const id of ['climate-region-count', 'climate-series-count', 'climate-latest-date', 'climate-baseline-years']) $(id).textContent = '—';
    void initClimate(selection);
    if (previousCrop !== crop) updateSourceSummary(crop);
  }
  function changeRegion() {
    populateMetrics(activeScope());
    populateRegionOptions();
    void selectRegion(els.region.value);
  }
  function changeMeasure() {
    const region = els.region.value;
    populateRegionOptions();
    if (region === els.region.value) void renderChart();
    else void selectRegion(els.region.value);
  }
  els.crop.addEventListener('change', () => changeClimateCatalog(false));
  els.source.addEventListener('change', () => changeClimateCatalog(true));
  els.country.addEventListener('change', () => { els.search.value = ''; populateScales(); populateMacroRegions(); populateRegions(); });
  els.scale.addEventListener('change', () => { els.search.value = ''; populateMacroRegions(els.macro.value); populateRegions(); });
  els.macro.addEventListener('change', () => { els.search.value = ''; populateRegions(); });
  els.search.addEventListener('input', () => populateRegions(els.region.value));
  els.region.addEventListener('change', changeRegion);
  els.metric.addEventListener('change', () => { populateModes(); changeMeasure(); });
  els.mode.addEventListener('change', changeMeasure);
  function activateClimate() {
    requestAnimationFrame(() => {
      if (!catalog) return;
      if (isGallery()) { void renderGallery(); return; }
      if (!selectedSeries && els.region.value) void selectRegion(els.region.value);
      else void renderChart();
    });
  }
  document.querySelector('[data-view="climate"]')?.addEventListener('click', activateClimate);
  window.addEventListener('hashchange', () => { if (location.hash === '#climate') activateClimate(); });
  void initClimate();
  updateSourceSummary(crop);

  // 割胶风险导出与气候序列分开读取；没有导出文件时只显示明确的等待状态。
  const risk = {
    country: $('risk-country'), scale: $('risk-scale'), region: $('risk-region'),
    status: $('risk-data-status'), generated: $('risk-generated'),
    overview: $('risk-overview'), history: $('risk-history'), list: $('risk-list')
  };
  let tapping = null;
  const latestDay = entry => Array.isArray(entry?.daily) ? [...entry.daily].reverse().find(day => day?.date) : null;
  function riskLevel(level) {
    const value = String(level || '').toLowerCase();
    if (!value || value === 'null' || value === 'unknown') return ['数据不足', ''];
    if (value.includes('high') || value.includes('高') || value.includes('严重')) return ['高', 'is-high'];
    if (value.includes('medium') || value.includes('moderate') || value.includes('中')) return ['中', 'is-mid'];
    if (value.includes('low') || value.includes('低')) return ['低', 'is-low'];
    return [String(level), ''];
  }
  function pct(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    const number = Number(value);
    return `${(number <= 1 ? number * 100 : number).toFixed(1)}%`;
  }
  function riskCard(label, value, note, alert = false) {
    const card = document.createElement('div');
    card.className = `risk-card${alert ? ' is-alert' : ''}`;
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('strong'); b.textContent = value;
    const c = document.createElement('small'); c.textContent = note;
    card.append(a, b, c);
    return card;
  }
  function riskRow(label, day, secondary = '') {
    const row = document.createElement('div'); row.className = 'risk-row';
    const name = document.createElement('strong'); name.textContent = label;
    const level = document.createElement('span');
    const [levelText, levelClass] = riskLevel(day?.risk_level);
    level.className = `risk-level ${levelClass}`; level.textContent = levelText;
    const amount = document.createElement('span'); amount.textContent = `${fmtDate(day?.date)} · 不利条件占比 ${pct(day?.adverse_share)}`;
    const reason = document.createElement('span');
    const weather = day?.expected_window_hours === 5
      ? (day.evening_rain_mm == null ? '' : `晚间19–24时降水 ${day.evening_rain_mm > 0 && day.evening_rain_mm < .01 ? '<0.01' : day.evening_rain_mm.toFixed(2)} mm`)
      : day ? [
      day.dawn_rain_mm == null ? '' : `清晨降水 ${Number(day.dawn_rain_mm).toFixed(1)} mm`,
      day.dawn_rain_hours == null ? '' : `清晨有雨 ${Number(day.dawn_rain_hours).toFixed(1)} 小时`,
      day.previous_night_rain_hours == null ? '' : `前夜有雨 ${Number(day.previous_night_rain_hours).toFixed(1)} 小时`
    ].filter(Boolean).join('、') : '';
    reason.textContent = [weather, Array.isArray(day?.reason) ? day.reason.join('；') : day?.reason, secondary]
      .filter(Boolean).join(' · ') || '暂无完整判断依据';
    row.append(name, level, amount, reason);
    return row;
  }
  function riskCountryIds() {
    return [...new Set([...(tapping.countries || []), ...(tapping.regions || []), ...(tapping.groups || [])]
      .map(item => item.country_iso3 || item.iso3).filter(Boolean))];
  }
  function riskEntities() {
    const country = risk.country.value;
    return risk.scale.value === 'subregion'
      ? (tapping.groups || []).filter(item => item.country_iso3 === country)
      : (tapping.regions || []).filter(item => item.country_iso3 === country);
  }
  function populateRiskRegions() {
    risk.region.replaceChildren();
    const mode = risk.scale.value;
    if (mode === 'country') {
      risk.region.append(option('', '国家概览'));
      risk.region.disabled = true;
    } else {
      const items = riskEntities();
      for (const item of items) risk.region.append(option(mode === 'subregion' ? item.group_id : item.id,
        item.label || item.name || item.name_zh || item.name_original || item.id));
      risk.region.disabled = !items.length;
    }
    renderRisk();
  }
  function renderRiskHistory(entry) {
    risk.history.replaceChildren();
    const summary = entry?.history_summary;
    if (!summary) { risk.history.hidden = true; return; }
    const title = document.createElement('h3'); title.textContent = '历史天气不利日数';
    const intro = document.createElement('p');
    intro.textContent = `${fmtDate(summary.period_start)}—${fmtDate(summary.period_end)}，按已知日统计；部分年份只覆盖所列日期，不能视为全年。未知日不计入不利比例，也不等于实际停割。`;
    const grid = document.createElement('div'); grid.className = 'risk-history-grid';
    for (const [key, label] of [['low', '低'], ['medium', '中'], ['high', '高'], ['unknown', '未知']]) {
      const card = document.createElement('div');
      const text = document.createElement('span'); text.textContent = `${label}级天气日`;
      const count = document.createElement('strong'); count.textContent = String(summary.counts?.[key] ?? '—');
      card.append(text, count); grid.append(card);
    }
    const years = document.createElement('div'); years.className = 'risk-history-years';
    for (const year of summary.yearly || []) {
      const line = document.createElement('div');
      line.textContent = `${year.year} 年 ${fmtDate(year.period_start)}—${fmtDate(year.period_end)}：中/高 ${year.adverse_days ?? '—'} 日，已知 ${year.known_days ?? '—'} 日，占已知日 ${pct(year.adverse_day_share_of_known)}；未知 ${year.counts?.unknown ?? '—'} 日。`;
      years.append(line);
    }
    risk.history.append(title, intro, grid, years);
    risk.history.hidden = false;
  }
  function renderRisk() {
    if (!tapping) return;
    const country = risk.country.value;
    const mode = risk.scale.value;
    const regions = (tapping.regions || []).filter(item => item.country_iso3 === country);
    const groups = (tapping.groups || []).filter(item => item.country_iso3 === country);
    const countryResult = (tapping.countries || []).find(item => (item.country_iso3 || item.iso3) === country);
    risk.overview.replaceChildren(); risk.list.replaceChildren();
    if (mode === 'country') {
      const valid = regions.filter(item => item.point_count > 0 &&
        latestDay(item)?.risk_level && latestDay(item).risk_level !== 'unknown');
      const nationalDay = latestDay(countryResult);
      const latest = nationalDay?.date || valid.map(item => latestDay(item).date).sort().at(-1);
      if (nationalDay) {
        const [levelText, levelClass] = riskLevel(nationalDay.risk_level);
        risk.overview.append(
          riskCard('已采样国别天气不利等级', levelText, `资料日期 ${fmtDate(latest)}`, levelClass === 'is-high'),
          riskCard('不利条件占比', pct(nationalDay.adverse_share),
            nationalDay.covered_reference_weight_share == null ? '去重格点等权样本诊断；非全国胶园比例' : '仅在已覆盖参考权重内计算'),
          riskCard('有格点且可判定的产区', String(valid.length), `${regions.length} 个候选产区；大区结果见下方`)
        );
        risk.overview.append(
          nationalDay.covered_reference_weight_share == null
            ? riskCard('目录地区覆盖', `${valid.length} / ${regions.length}`, '国别格点等权诊断，无面积权重覆盖率')
            : riskCard('已采样地区参考权重覆盖', pct(nationalDay.covered_reference_weight_share),
              `有格点可判定地区 ${valid.length} / ${regions.length}；非胶园覆盖率`),
          riskCard('历史资料窗口', `${tapping.date_range?.days ?? '—'} 天`,
            `${fmtDate(tapping.date_range?.start)}—${fmtDate(tapping.date_range?.end)}`),
          riskCard('资料性质', '再分析', '不是实时天气或未来预报')
        );
      } else {
        risk.overview.append(
          riskCard('国别结果', '暂无', '不由重叠产区直接相加推算'),
          riskCard('最新资料日', fmtDate(latest), '历史再分析，不是未来预测'),
          riskCard('有格点且可判定的产区', String(valid.length), `${regions.length} 个候选产区`)
        );
      }
      const listed = groups.length ? groups : regions;
      for (const item of listed) risk.list.append(riskRow(item.label || item.name || item.name_zh || item.name_original || item.id,
        latestDay(item), `${item.region_ids?.length || item.point_count || 0} 个${groups.length ? '候选产区' : '格点'}`));
      risk.status.textContent = `${countryNames.get(country) || country}：显示导出的国别历史诊断，并浏览${groups.length ? '大区' : '产区'}结果。${countryResult?.quality_warning || ''} 不同层级和重叠产区不能重复相加。`;
      renderRiskHistory(countryResult);
    } else {
      const item = riskEntities().find(entry =>
        (mode === 'subregion' ? entry.group_id : entry.id) === risk.region.value);
      if (!item) {
        risk.status.textContent = '此层级暂无可查看的导出结果。';
        risk.overview.hidden = true; risk.history.hidden = true; risk.list.hidden = true; return;
      }
      const day = latestDay(item);
      const [levelText, levelClass] = riskLevel(day?.risk_level);
      const hasReferenceCoverage = day?.covered_reference_weight_share != null;
      risk.overview.append(
        riskCard('最新历史天气不利等级', levelText, `资料日期 ${fmtDate(day?.date)}`, levelClass === 'is-high'),
        riskCard('不利条件占比', pct(day?.adverse_share), '仅在已覆盖格点/地区权重内计算'),
        riskCard(hasReferenceCoverage ? '已采样地区参考权重覆盖' : '已选格点数据完整权重',
          pct(day?.covered_reference_weight_share ?? day?.covered_point_weight_share),
          hasReferenceCoverage ? `有效地区 ${day?.valid_region_count ?? '—'} / ${day?.region_count ?? '—'}；非胶园覆盖率`
            : `有效格点 ${day?.valid_point_count ?? '—'} / ${day?.point_count ?? item.point_count ?? '—'}；非地理覆盖率`)
      );
      if (mode === 'region' && Array.isArray(item.point_ids)) {
        const pointDays = (tapping.points || []).filter(point => item.point_ids.includes(point.id))
          .map(point => latestDay(point)).filter(pointDay => pointDay?.date === day?.date);
        const evening = Boolean(item.tapping_rule) && day?.expected_window_hours === 5;
        const dawnRain = pointDays.map(pointDay => evening ? pointDay.evening_rain_mm : pointDay.dawn_rain_mm).filter(Number.isFinite);
        const nightHours = pointDays.map(pointDay => evening ? pointDay.evening_rain_hours : pointDay.previous_night_rain_hours).filter(Number.isFinite);
        const range = (values, unit) => values.length
          ? `${Math.min(...values).toFixed(1)}${values.length > 1 ? `–${Math.max(...values).toFixed(1)}` : ''} ${unit}` : '—';
        risk.overview.append(
          riskCard('入选格点主要窗口降水', range(dawnRain, 'mm'), `${evening ? '北京时间19:00–24:00' : tapping.method?.local_windows?.dawn || '以数据说明为准'} · ${dawnRain.length} 个有效格点`),
          riskCard(evening ? '入选格点晚间有雨' : '入选格点割前有雨', range(nightHours, '小时'), `${evening ? '北京时间19:00–24:00' : tapping.method?.local_windows?.previous_night || '以数据说明为准'} · ${nightHours.length} 个有效格点`),
          riskCard('关联暂定格点', String(item.point_count ?? item.point_ids.length), item.quality_warning || '格点不等于整片胶园')
        );
        const referenceTons = day?.reference_annual_production_exposed_tons_proxy;
        const referenceArea = day?.tappable_area_exposed_ha_proxy;
        if (referenceTons != null) risk.overview.append(riskCard(
          '参考年产量天气暴露当量', `${(Number(referenceTons) / 10000).toFixed(2)} 万吨`,
          `${item.reference?.year || '参考年'}产量 × 暂定格点不利比例；不是当天减产`, true));
        if (referenceArea != null) risk.overview.append(riskCard(
          '参考可割面积天气暴露当量', `${Number(referenceArea).toLocaleString('zh-CN', {maximumFractionDigits: 0})} 公顷`,
          '仅多格点低可信试算；不是已核实受影响面积', true));
      } else {
        risk.overview.append(
          riskCard('有效候选产区', String(day?.valid_region_count ?? '—'), `目录共 ${day?.region_count ?? item.region_ids?.length ?? '—'} 区`),
          riskCard('参考权重口径', weightBasisLabel(day?.weight_basis || item.weight_basis), '仅已采样地区历史天气'),
          riskCard('资料性质', '再分析', '不是实时天气或未来预报')
        );
      }
      for (const record of [...(item.daily || [])].slice(-12).reverse())
        risk.list.append(riskRow(item.label || item.name || item.name_zh || item.name_original || item.id, record));
      risk.status.textContent = `${item.label || item.name || item.name_zh || item.name_original || item.id} · ${mode === 'subregion' ? '大区' : '产区'}历史回分析。${item.quality_warning || ''}`;
      renderRiskHistory(item);
    }
    risk.overview.hidden = false; risk.list.hidden = false;
  }
  async function initRisk() {
    try {
      const response = await fetch(new URL('tapping.json', base), {cache: 'no-store'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (![1, 2, 3, 4].includes(data.schema_version) || !Array.isArray(data.regions)) throw new Error('割胶风险文件格式不符合支持的版本');
      tapping = data;
      if (!risk.country) { renderAutoReading(); return; }
      const method = data.method || {};
      $('risk-method-text').textContent = [
        `资料：${data.observation_type || 'ERA5-Land 历史再分析'}；${fmtDate(data.date_range?.start)}—${fmtDate(data.date_range?.end)}。`,
        method.china_evening_rule,
        `前夜窗口：${method.local_windows?.previous_night || '—'}；清晨窗口：${method.local_windows?.dawn || '—'}。有雨小时阈值：${method.rain_hour_threshold_mm ?? '—'} mm/h。`,
        ...Object.entries(method.risk_rules || {}).map(([key, rule]) => `${riskLevel(key)[0]}：${rule}`),
        method.threshold_status || '',
        method.adverse_share_definition || '',
        data.global_warning || ''
      ].filter(Boolean).join('\n');
      risk.generated.textContent = `历史回分析 · 导出 ${fmtTimestamp(data.generated_at_utc || data.generated_utc)}`;
      risk.country.replaceChildren();
      for (const iso3 of riskCountryIds()) {
        const country = (data.countries || []).find(item => (item.country_iso3 || item.iso3) === iso3);
        risk.country.append(option(iso3, country?.label || countryNames.get(iso3) || iso3));
      }
      risk.country.disabled = !risk.country.options.length;
      risk.scale.disabled = !risk.country.options.length;
      if (risk.country.options.length) { risk.scale.value = 'country'; populateRiskRegions(); }
      else risk.status.textContent = '割胶风险文件已读取，但没有可查看的地区。';
      renderAutoReading();
    } catch (error) {
      if (!risk.country) return;
      risk.generated.textContent = '等待本地风险数据导出';
      risk.status.textContent = `尚未读取 data/tapping.json（${error.message}）。此处暂不显示任何模拟风险等级。`;
      risk.overview.hidden = true; risk.history.hidden = true; risk.list.hidden = true;
    }
  }
  risk.country?.addEventListener('change', populateRiskRegions);
  risk.scale?.addEventListener('change', populateRiskRegions);
  risk.region?.addEventListener('change', renderRisk);
  void initRisk();
})();
