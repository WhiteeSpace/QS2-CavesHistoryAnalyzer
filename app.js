/**
 * Caves history analyzer - Client-side Web Application
 * Minimalist Dark Mode Interface
 */

const BASE_URL = "https://http.v2.queslar.com";
const STORAGE_KEY = "queslar_api_key";

// Per-recipe color mappings
const RECIPE_COLORS = {
  diamonds: "#38bdf8",
  recipeEnhance: "#10b981",
  recipeFighterEquipment: "#f87171",
  recipeImplicit: "#2dd4bf",
  recipeLock: "#c084fc",
  recipeMerge: "#f472b6",
  recipePets: "#fbcfe8",
  recipeSanctum: "#ec4899",
  recipeSculpture: "#fb923c",
  recipeUpgrade: "#a3e635"
};

// Strict list of recipes that can drop in Caves
const CAVE_RECIPE_TYPES_LIST = [
  "recipeEnhance",
  "recipeFighterEquipment",
  "recipeImplicit",
  "recipeLock",
  "recipeMerge",
  "recipePets",
  "recipeSanctum",
  "recipeSculpture",
  "recipeUpgrade"
];

const ALL_RECIPE_TYPES = new Set(CAVE_RECIPE_TYPES_LIST);

// State Management
let state = {
  apiKey: "",
  rawRuns: [],
  allRuns: [],
  houseData: null,
  marketHistData: {},
  scopeType: "1", // 1: All, 2: Count, 3: Timeframe
  countLimit: 20,
  timeframeHours: 24.0,
  selectedRecipe: null
};

// Formatting Utilities
function formatGold(amount) {
  if (amount >= 1_000_000_000) return (amount / 1_000_000_000).toFixed(2) + "B";
  if (amount >= 1_000_000) return (amount / 1_000_000).toFixed(2) + "M";
  if (amount >= 1_000) return (amount / 1_000).toFixed(1) + "k";
  return Math.round(amount).toLocaleString();
}

function formatNumber(num) {
  return Math.round(num).toLocaleString();
}

function formatSeconds(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hours}h ${minutes}m ${secs}s`;
}

function getItemColor(itemType) {
  return RECIPE_COLORS[itemType] || "#a1a1aa";
}

function showStatus(msg, type = "info") {
  const statusDiv = document.getElementById("statusMessage");
  if (!statusDiv) return;
  
  if (!msg) {
    statusDiv.className = "hidden";
    statusDiv.innerHTML = "";
    return;
  }

  statusDiv.classList.remove("hidden");
  statusDiv.innerHTML = msg;

  if (type === "error") {
    statusDiv.style.background = "rgba(239, 68, 68, 0.1)";
    statusDiv.style.borderColor = "rgba(239, 68, 68, 0.3)";
    statusDiv.style.color = "#fca5a5";
  } else if (type === "success") {
    statusDiv.style.background = "rgba(16, 185, 129, 0.1)";
    statusDiv.style.borderColor = "rgba(16, 185, 129, 0.3)";
    statusDiv.style.color = "#6ee7b7";
  } else {
    statusDiv.style.background = "rgba(255, 255, 255, 0.04)";
    statusDiv.style.borderColor = "rgba(255, 255, 255, 0.1)";
    statusDiv.style.color = "#e4e4e7";
  }
}

// Populate Cave-Droppable Recipes into Filter Dropdown
function initCaveRecipeFilter() {
  const select = document.getElementById("recipeSelect");
  select.innerHTML = '<option value="ALL">All Cave Recipes</option>';
  const sortedRecipes = [...CAVE_RECIPE_TYPES_LIST].sort();
  sortedRecipes.forEach(r => {
    const opt = document.createElement("option");
    opt.value = r;
    opt.textContent = r;
    select.appendChild(opt);
  });
}

// DOM Elements Initialization
document.addEventListener("DOMContentLoaded", () => {
  initCaveRecipeFilter();
  setupEventListeners();

  const savedKey = localStorage.getItem(STORAGE_KEY);
  if (savedKey) {
    document.getElementById("apiKeyInput").value = savedKey;
    state.apiKey = savedKey;
    loadAllData();
  } else {
    // Auto-load key from api_key.txt if available
    fetch("api_key.txt")
      .then(res => {
        if (res.ok) return res.text();
        throw new Error("No api_key.txt");
      })
      .then(keyText => {
        const key = keyText.trim();
        if (key && key.length > 5) {
          document.getElementById("apiKeyInput").value = key;
          state.apiKey = key;
          localStorage.setItem(STORAGE_KEY, key);
          loadAllData();
        }
      })
      .catch(() => {
        showStatus("Enter your Queslar API key above, set parameters, and click Analyze Data.", "info");
      });
  }
});

function setupEventListeners() {
  // Toggle Key Visibility
  document.getElementById("btnToggleEye").addEventListener("click", () => {
    const input = document.getElementById("apiKeyInput");
    input.type = input.type === "password" ? "text" : "password";
  });

  // Fetch Data Button
  document.getElementById("btnFetchData").addEventListener("click", () => {
    const inputVal = document.getElementById("apiKeyInput").value;
    const key = inputVal ? inputVal.trim() : "";
    if (!key) {
      showStatus("Please enter your Queslar API key before clicking Analyze Data.", "error");
      return;
    }
    if (document.getElementById("rememberKey").checked) {
      localStorage.setItem(STORAGE_KEY, key);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    state.apiKey = key;
    loadAllData();
  });

  // Scope Radio Buttons
  document.querySelectorAll("[data-scope]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-scope]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.scopeType = btn.getAttribute("data-scope");

      // Show/Hide relevant sub-controls
      document.getElementById("countControl").classList.toggle("hidden", state.scopeType !== "2");
      document.getElementById("timeframeControl").classList.toggle("hidden", state.scopeType !== "3");
      
      const isCustomTF = state.scopeType === "3" && document.getElementById("timeframeSelect").value === "custom";
      document.getElementById("customTimeframeControl").classList.toggle("hidden", !isCustomTF);
      
      document.getElementById("scopeWarning").classList.toggle("hidden", state.scopeType !== "1");

      updateAnalysis();
    });
  });

  // Count & Timeframe Inputs
  document.getElementById("countInput").addEventListener("input", (e) => {
    state.countLimit = parseInt(e.target.value) || 20;
    updateAnalysis();
  });

  document.getElementById("timeframeSelect").addEventListener("change", (e) => {
    const val = e.target.value;
    if (val === "custom") {
      document.getElementById("customTimeframeControl").classList.remove("hidden");
    } else {
      document.getElementById("customTimeframeControl").classList.add("hidden");
      state.timeframeHours = parseFloat(val);
      updateAnalysis();
    }
  });

  document.getElementById("customTimeframeInput").addEventListener("input", (e) => {
    let hrs = parseFloat(e.target.value) || 24;
    if (hrs > 24) hrs = 24;
    state.timeframeHours = hrs;
    updateAnalysis();
  });

  // Recipe Selector
  document.getElementById("recipeSelect").addEventListener("change", (e) => {
    state.selectedRecipe = e.target.value === "ALL" ? null : e.target.value;
    updateAnalysis();
  });
}

// API Data Loading
async function loadAllData() {
  const btn = document.getElementById("btnFetchData");
  const spinner = document.getElementById("loadingSpinner");
  const badge = document.getElementById("apiStatusBadge");
  
  btn.disabled = true;
  spinner.classList.remove("hidden");
  badge.textContent = "Connecting...";
  badge.style.color = "var(--text-muted)";

  showStatus("Connecting to Queslar API... Fetching cave history (24h max) & 48h market trade data...", "info");

  try {
    // 1. Fetch Cave History & House Data
    const headers = { "QUESLAR-API-KEY": state.apiKey };
    const [caveRes, houseRes] = await Promise.all([
      fetch(`${BASE_URL}/api/character/cave-history`, { headers }),
      fetch(`${BASE_URL}/api/character/house`, { headers })
    ]);

    if (!caveRes.ok) {
      if (caveRes.status === 400 || caveRes.status === 401) {
        throw new Error("Invalid API Key. Please check your Queslar API key and try again.");
      } else {
        throw new Error(`Cave History API returned status ${caveRes.status}`);
      }
    }

    const caveJson = await caveRes.json();
    state.rawRuns = caveJson.output || [];

    if (!state.rawRuns.length) {
      showStatus("Connected to API successfully, but no cave history runs were found for this character.", "error");
      badge.textContent = "No Data";
      return;
    }

    if (houseRes.ok) {
      const houseJson = await houseRes.json();
      state.houseData = houseJson.output || null;
    }

    // Process Runs
    state.allRuns = state.rawRuns.map(entry => {
      const depth = entry.depth || {};
      const desc = entry.descriptionData || {};
      return {
        startDepth: depth.start || 0,
        endDepth: depth.end || 0,
        rarity: (desc.rarity || "unknown").toLowerCase(),
        timestamp: new Date(entry._creationTime || 0),
        drops: entry.drops || [],
        leaveReason: (entry.leaveReason || "unknown").trim().toLowerCase()
      };
    }).sort((a, b) => b.timestamp - a.timestamp);

    // Collect All Dropped Items in recent runs + Cave Recipe types
    const droppedItems = new Set(["diamonds"]);
    state.allRuns.forEach(run => {
      run.drops.forEach(drop => {
        if (ALL_RECIPE_TYPES.has(drop.type)) droppedItems.add(drop.type);
      });
    });

    // 2. Fetch 48h Market History for All Dropped Items
    showStatus(`Fetching 48h market trade history for ${droppedItems.size} items...`, "info");
    await fetchMarketTradeAverages(droppedItems);

    // Render Dashboard
    document.getElementById("dashboard").classList.remove("hidden");
    updateAnalysis();

    badge.textContent = "Connected";
    badge.style.color = "var(--color-recipe)";
    showStatus(`Analysis Complete. Loaded ${state.allRuns.length} cave runs and 48-hour market trade averages.`, "success");

  } catch (err) {
    let msg = `Error: ${err.message}`;
    if (window.location.protocol === "file:") {
      msg += `<br><br>Running locally via file://? Your browser blocks API calls from local files. Please run <strong>run_web_app.cmd</strong> to open via <code>http://localhost:8989</code>!`;
    }
    badge.textContent = "API Error";
    badge.style.color = "var(--color-danger)";
    showStatus(msg, "error");
    console.error(err);
  } finally {
    btn.disabled = false;
    spinner.classList.add("hidden");
  }
}

async function fetchMarketTradeAverages(itemSet) {
  const headers = { "QUESLAR-API-KEY": state.apiKey };
  state.marketHistData = {};

  const promises = Array.from(itemSet).map(async (itemName) => {
    try {
      const res = await fetch(`${BASE_URL}/api/market/currency/history?buyCurrency=${itemName}&sellCurrency=gold`, { headers });
      if (res.ok) {
        const json = await res.json();
        const trades = json.output || [];
        const buys = trades.filter(t => t.orderType === "buy" && t.price > 0).map(t => t.price);
        const sells = trades.filter(t => t.orderType === "sell" && t.price > 0).map(t => t.price);
        const alls = trades.filter(t => t.price > 0).map(t => t.price);

        const avgBuy = buys.length ? (buys.reduce((a, b) => a + b, 0) / buys.length) : 0;
        const avgSell = sells.length ? (sells.reduce((a, b) => a + b, 0) / sells.length) : 0;
        const avgAll = alls.length ? (alls.reduce((a, b) => a + b, 0) / alls.length) : 0;

        state.marketHistData[itemName] = { buyAvg: avgBuy, sellAvg: avgSell, avg: avgAll, count: alls.length };
      }
    } catch (e) {
      state.marketHistData[itemName] = { buyAvg: 0, sellAvg: 0, avg: 0, count: 0 };
    }
  });

  await Promise.all(promises);
}

// Analysis & Rendering Engine
function updateAnalysis() {
  if (!state.allRuns.length) return;

  // Filter Runs based on Scope Choice
  let runs = [...state.allRuns];
  let scopeLabel = `All ${runs.length} caves`;

  if (state.scopeType === "2") {
    const limit = Math.min(state.countLimit, runs.length);
    runs = runs.slice(0, limit);
    scopeLabel = `Last ${limit} caves`;
  } else if (state.scopeType === "3") {
    const latestTime = runs[0].timestamp;
    const cutoffTime = new Date(latestTime.getTime() - state.timeframeHours * 3600 * 1000);
    runs = runs.filter(r => r.timestamp >= cutoffTime);
    scopeLabel = `Last ${state.timeframeHours.toFixed(1)} hours (${runs.length} caves)`;
  }

  // Update Scope Label UI
  document.getElementById("scopeBadge").textContent = scopeLabel;

  // Aggregation Counters
  let totalDiamonds = 0;
  let totalFighterGold = 0;
  let totalDeaths = 0;
  const recipeCounts = {};
  const rarityCounts = {};
  const rarityTime = {};
  const rarityDiamonds = {};
  const rarityRecipes = {};
  const rarityDeaths = {};
  const depthRuns = {};
  const depthDiamonds = {};
  const depthRecipes = {};
  const leaveReasons = {};

  runs.forEach((run, idx) => {
    const rarity = run.rarity;
    rarityCounts[rarity] = (rarityCounts[rarity] || 0) + 1;
    leaveReasons[run.leaveReason] = (leaveReasons[run.leaveReason] || 0) + 1;

    if (run.leaveReason.includes("died")) {
      totalDeaths++;
      rarityDeaths[rarity] = (rarityDeaths[rarity] || 0) + 1;
    }

    const depthCount = Math.max(run.endDepth - run.startDepth + 1, 1);
    for (let d = run.startDepth; d <= run.endDepth; d++) {
      depthRuns[d] = (depthRuns[d] || 0) + 1;
    }

    // Drops processing
    run.drops.forEach(drop => {
      const type = drop.type;
      const amount = drop.amount || 0;

      if (type === "diamonds") {
        totalDiamonds += amount;
        rarityDiamonds[rarity] = (rarityDiamonds[rarity] || 0) + amount;
        const share = amount / depthCount;
        for (let d = run.startDepth; d <= run.endDepth; d++) {
          depthDiamonds[d] = (depthDiamonds[d] || 0) + share;
        }
      } else if (type === "fighterGold") {
        totalFighterGold += amount;
      } else if (ALL_RECIPE_TYPES.has(type)) {
        recipeCounts[type] = (recipeCounts[type] || 0) + amount;
        if (!state.selectedRecipe || state.selectedRecipe === type) {
          rarityRecipes[rarity] = (rarityRecipes[rarity] || 0) + amount;
          const share = amount / depthCount;
          for (let d = run.startDepth; d <= run.endDepth; d++) {
            depthRecipes[d] = (depthRecipes[d] || 0) + share;
          }
        }
      }
    });

    // Time gap calculation
    if (idx < runs.length - 1) {
      const durationSec = Math.max(0, (run.timestamp - runs[idx + 1].timestamp) / 1000);
      rarityTime[rarity] = (rarityTime[rarity] || 0) + durationSec;
    }
  });

  const totalTrackedSeconds = Object.values(rarityTime).reduce((a, b) => a + b, 0);
  const totalAllRecipes = Object.values(recipeCounts).reduce((a, b) => a + b, 0);

  // Market Valuations
  const diaMarket = state.marketHistData["diamonds"] || { avg: 0 };
  const diaGoldVal = totalDiamonds * diaMarket.avg;

  let totalRecipesGoldVal = 0;
  const itemMarketSummary = {};

  if (totalDiamonds > 0) {
    itemMarketSummary["diamonds"] = {
      count: totalDiamonds,
      buyAvg: diaMarket.buyAvg || 0,
      sellAvg: diaMarket.sellAvg || 0,
      avg: diaMarket.avg || 0,
      totalGold: diaGoldVal,
      isRecipe: false
    };
  }

  Object.entries(recipeCounts).forEach(([rtype, cnt]) => {
    const minfo = state.marketHistData[rtype] || { buyAvg: 0, sellAvg: 0, avg: 0 };
    const estGold = cnt * minfo.avg;
    totalRecipesGoldVal += estGold;

    itemMarketSummary[rtype] = {
      count: cnt,
      buyAvg: minfo.buyAvg,
      sellAvg: minfo.sellAvg,
      avg: minfo.avg,
      totalGold: estGold,
      isRecipe: true
    };
  });

  const totalDropsGoldVal = totalRecipesGoldVal + diaGoldVal;

  // Render UI Sections
  renderKpi({
    analyzedCaves: runs.length,
    totalDiamonds,
    totalFighterGold,
    totalAllRecipes,
    totalDropsGoldVal,
    totalRecipesGoldVal,
    diaGoldVal,
    totalDeaths,
    deathRate: runs.length ? ((totalDeaths / runs.length) * 100).toFixed(1) : 0,
    totalTrackedSeconds
  });

  renderHouseUpgrades();
  renderRarityDrops(rarityCounts, rarityDeaths, rarityDiamonds, rarityRecipes, rarityTime);
  renderDepthDrops(depthRuns, depthDiamonds, depthRecipes);
  renderItemBreakdown(itemMarketSummary);
  renderExitReasons(leaveReasons, runs.length);
}

// 1. KPI Rendering
function renderKpi(data) {
  document.getElementById("kpiCaves").textContent = formatNumber(data.analyzedCaves);
  document.getElementById("kpiDiamonds").textContent = formatNumber(data.totalDiamonds);
  document.getElementById("kpiGold").textContent = formatNumber(data.totalFighterGold);
  document.getElementById("kpiRecipes").textContent = formatNumber(data.totalAllRecipes);
  document.getElementById("kpiEstValue").textContent = "~" + formatGold(data.totalDropsGoldVal);
  document.getElementById("kpiEstSub").textContent = `Recipes: ~${formatGold(data.totalRecipesGoldVal)} | Diamonds: ~${formatGold(data.diaGoldVal)}`;
  document.getElementById("kpiDeaths").textContent = `${data.totalDeaths} (${data.deathRate}%)`;
  document.getElementById("kpiTime").textContent = formatSeconds(data.totalTrackedSeconds);
}

// 2. House Upgrades
function renderHouseUpgrades() {
  const container = document.getElementById("houseGrid");
  container.innerHTML = "";

  if (!state.houseData) {
    container.innerHTML = '<div style="color: var(--text-dim);">House data unavailable.</div>';
    return;
  }

  const items = [
    { name: "Chairs", key: "chairs" },
    { name: "Carpet", key: "carpet" },
    { name: "Table", key: "table" },
    { name: "Stove", key: "stove" },
    { name: "Sink", key: "sink" },
    { name: "Couch", key: "couch" },
    { name: "Candlestick", key: "candlestick" }
  ];

  let totalLvl = 0;
  items.forEach(item => {
    const lvl = state.houseData[item.key] || 0;
    totalLvl += lvl;

    const div = document.createElement("div");
    div.className = "house-item";
    div.innerHTML = `
      <div class="house-item-name">${item.name}</div>
      <div class="house-item-lvl">${lvl}</div>
    `;
    container.appendChild(div);
  });

  document.getElementById("houseTotalBadge").textContent = `${totalLvl} Upgrades`;
}

// 3. Rarity Summary
function renderRaritySummary(rarityCounts, rarityDeaths, rarityTime) {
  const tbody = document.getElementById("raritySummaryBody");
  tbody.innerHTML = "";

  Object.keys(rarityCounts).sort().forEach(rarity => {
    const total = rarityCounts[rarity];
    const deaths = rarityDeaths[rarity] || 0;
    const pct = total ? ((deaths / total) * 100).toFixed(1) : "0.0";
    const time = rarityTime[rarity] || 0;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="item-badge rarity-${rarity}"><span class="dot" style="background: currentColor;"></span>${rarity.charAt(0).toUpperCase() + rarity.slice(1)}</span></td>
      <td>${formatNumber(total)} runs</td>
      <td style="color: ${deaths > 0 ? 'var(--color-danger)' : 'var(--text-dim)'}">${deaths} deaths (${pct}%)</td>
      <td style="color: var(--color-time);">${formatSeconds(time)}</td>
    `;
    tbody.appendChild(tr);
  });
}

// 4. Diamonds & Recipes by Rarity
function renderRarityDrops(rarityCounts, rarityDeaths, rarityDiamonds, rarityRecipes, rarityTime) {
  const tbody = document.getElementById("rarityDropsBody");
  tbody.innerHTML = "";

  Object.keys(rarityCounts).sort().forEach(rarity => {
    const total = rarityCounts[rarity];
    const deaths = rarityDeaths[rarity] || 0;
    const diamonds = rarityDiamonds[rarity] || 0;
    const recipes = rarityRecipes[rarity] || 0;
    const timeSec = rarityTime[rarity] || 0;
    const rarityDays = timeSec > 0 ? timeSec / 86400.0 : 1.0;
    const d24h = (diamonds / rarityDays).toFixed(1);
    const r24h = (recipes / rarityDays).toFixed(1);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="item-badge rarity-${rarity}"><span class="dot" style="background: currentColor;"></span>${rarity.charAt(0).toUpperCase() + rarity.slice(1)}</span></td>
      <td>${formatNumber(total)}</td>
      <td style="color: ${deaths > 0 ? 'var(--color-danger)' : 'var(--text-dim)'}">${deaths}</td>
      <td style="color: var(--color-diamond);">${formatNumber(d24h)} / d</td>
      <td style="color: var(--color-recipe);">${formatNumber(r24h)} / d</td>
    `;
    tbody.appendChild(tr);
  });
}

// 5. Average Drops per Depth
function renderDepthDrops(depthRuns, depthDiamonds, depthRecipes) {
  const tbody = document.getElementById("depthDropsBody");
  tbody.innerHTML = "";

  Object.keys(depthRuns).map(Number).sort((a, b) => a - b).forEach(depth => {
    const n = depthRuns[depth];
    const diaAvg = (depthDiamonds[depth] / n).toFixed(2);
    const recAvg = (depthRecipes[depth] / n).toFixed(2);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="color: var(--text-main); font-weight: 700;">Depth ${depth}</td>
      <td style="color: var(--color-diamond);">${diaAvg} / run</td>
      <td style="color: var(--color-recipe);">${recAvg} / run</td>
      <td style="color: var(--text-dim);">${n} runs</td>
    `;
    tbody.appendChild(tr);
  });
}

// 6. Dropped Items & Recipes Breakdown (48h Market Averages)
function renderItemBreakdown(itemSummary) {
  const tbody = document.getElementById("itemBreakdownBody");
  tbody.innerHTML = "";

  const sortedItems = Object.entries(itemSummary).sort((a, b) => {
    if (a[1].isRecipe === b[1].isRecipe) return b[1].count - a[1].count;
    return a[1].isRecipe ? -1 : 1;
  });

  sortedItems.forEach(([itype, info]) => {
    const color = getItemColor(itype);
    const bStr = info.buyAvg > 0 ? formatGold(info.buyAvg) : "-";
    const sStr = info.sellAvg > 0 ? formatGold(info.sellAvg) : "-";
    const avgStr = info.avg > 0 ? formatGold(info.avg) : "-";
    const totalStr = info.totalGold > 0 ? formatGold(info.totalGold) : "0";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="item-badge" style="color: ${color};"><span class="dot" style="background: ${color};"></span>${itype}</span></td>
      <td>${formatNumber(info.count)}</td>
      <td style="color: var(--color-gold);">${bStr}</td>
      <td style="color: var(--color-gold);">${sStr}</td>
      <td style="color: var(--color-gold); font-weight: 700;">${avgStr}</td>
      <td style="color: var(--color-gold); font-weight: 700;">${totalStr} Gold</td>
    `;
    tbody.appendChild(tr);
  });
}

// 7. Exit Reasons
function renderExitReasons(reasons, totalRuns) {
  const container = document.getElementById("exitReasonsContainer");
  container.innerHTML = "";

  Object.entries(reasons).sort((a, b) => b[1] - a[1]).forEach(([reason, count]) => {
    const pct = totalRuns ? ((count / totalRuns) * 100).toFixed(1) : "0.0";
    const isDied = reason.includes("died");

    const div = document.createElement("div");
    div.style.marginBottom = "0.75rem";
    div.innerHTML = `
      <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 0.25rem;">
        <span style="color: ${isDied ? 'var(--color-danger)' : 'var(--color-recipe)'}; font-weight: 600;">${reason}</span>
        <span style="font-family: 'JetBrains Mono';">${count} (${pct}%)</span>
      </div>
      <div class="progress-bar-bg">
        <div class="progress-bar-fill" style="width: ${pct}%; background: ${isDied ? 'var(--color-danger)' : 'var(--color-recipe)'}"></div>
      </div>
    `;
    container.appendChild(div);
  });
}
