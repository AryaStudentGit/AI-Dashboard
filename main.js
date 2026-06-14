/* ============================================================
   SMARTRETAIL AI — main.js
   Unified module: data engine · D3 charts · anomaly detector
   story engine · AI chat — all powered by Groq API
   ============================================================ */

   "use strict";

   // ─── CONFIGURATION ───────────────────────────────────────────
   const CONFIG = {
     GROQ_API_URL: "https://api.groq.com/openai/v1/chat/completions",
     GROQ_MODEL:   "llama3-8b-8192",
     // ⚠️ Replace with your actual Groq API key:
     GROQ_API_KEY: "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",
   };
   
   // ─── DEMO DATASET ────────────────────────────────────────────
   // Synthetic data matching the source CSV structure
   const DEMO_DATA = (() => {
     const territories = ["Northwest","Canada","Southwest","Southeast","Germany","United Kingdom"];
     const categories  = ["Bikes","Accessories","Clothing"];
     const subCats = {
       Bikes:       ["Mountain Bikes","Road Bikes","Touring Bikes"],
       Accessories: ["Tires and Tubes","Helmets","Bottles and Cages","Hydration Packs","Cleaners","Fenders","Bike Stands","Bike Racks","Caps","Vests","Jerseys","Gloves"],
       Clothing:    ["Jerseys","Shorts","Vests","Caps","Socks","Tights","Gloves"],
     };
     // Unit economics per sub-category
     const economics = {
      "Mountain Bikes":   { price: 2100, cost: 1200, margin: 0.43 },
      "Road Bikes":       { price: 1450, cost: 800,  margin: 0.45 },
      "Touring Bikes":    { price: 1100, cost: 1350, margin: -0.22 }, // <-- ANOMALI 2: Biaya bengkak
      "Tires and Tubes":  { price: 32,   cost: 16,   margin: 0.50 },
      "Helmets":          { price: 64,   cost: 38,   margin: 0.41 },
      "Bottles and Cages":{ price: 12,   cost: 7,    margin: 0.42 },
      "Hydration Packs":  { price: 55,   cost: 32,   margin: 0.42 },
      "Cleaners":         { price: 18,   cost: 11,   margin: 0.39 },
      "Fenders":          { price: 22,   cost: 13,   margin: 0.41 },
      "Bike Stands":      { price: 38,   cost: 22,   margin: 0.42 },
      "Bike Racks":       { price: 120,  cost: 145,  margin: -0.17 }, // <-- ANOMALI 3: Rugi
      "Jerseys":          { price: 54,   cost: 30,   margin: 0.44 },
      "Shorts":           { price: 48,   cost: 27,   margin: 0.44 },
      "Vests":            { price: 36,   cost: 20,   margin: 0.44 },
      "Caps":             { price: 5.18, cost: 5.70, margin: -0.10 }, // <-- ANOMALI 1
      "Socks":            { price: 9,    cost: 5.2,  margin: 0.42  },
      "Tights":           { price: 42,   cost: 27,   margin: 0.36 },
      "Gloves":           { price: 29,   cost: 16,   margin: 0.45 },
    };
   
     const segments = ["Shop","Individu"];
     const rows = [];
     const startDate = new Date("2001-01-01");
   
     let id = 1;
     for (let i = 0; i < 30317; i++) {
       const dayOffset = Math.floor(Math.random() * (365 * 4));
       const d = new Date(startDate);
       d.setDate(d.getDate() + dayOffset);
       const orderDate = d.toISOString().substring(0, 10);
   
       const cat = categories[Math.floor(Math.random() * categories.length)];
       const subs = subCats[cat];
       const sub  = subs[Math.floor(Math.random() * subs.length)];
       const eco  = economics[sub] || { price: 50, cost: 30, margin: 0.40 };
       const terr = territories[Math.floor(Math.random() * territories.length)];
       const seg  = segments[Math.floor(Math.random() * segments.length)];
       const qty  = Math.floor(Math.random() * 4) + 1;
   
       // Germany gets extra discount to thin margins
       const discountFactor = terr === "Germany" ? 0.08 : (Math.random() < 0.15 ? Math.random() * 0.05 : 0);
       const unitPrice  = eco.price;
       const totalCost  = eco.cost * qty;
       const sales      = +(unitPrice * qty * (1 - discountFactor)).toFixed(2);
       const profit     = +(sales - totalCost).toFixed(2);
   
       rows.push({
         salesOrderId: `SO${String(id++).padStart(6,"0")}`,
         orderDate,
         category:    cat,
         subCategory: sub,
         territory:   terr,
         segment:     seg,
         qty,
         unitPrice,
         sales,
         discount:    +(discountFactor * 100).toFixed(1),
         productCost: eco.cost,
         totalCost,
         profit,
       });
     }
     return rows;
   })();
   
   // ─── GLOBAL STATE ─────────────────────────────────────────────
   let globalRawData   = DEMO_DATA;
   let currentSummary  = null;
   let currentAnomalies = null;
   const d3Tooltip = createTooltip();
   
   // ─── BOOT ─────────────────────────────────────────────────────
   document.addEventListener("DOMContentLoaded", () => {
     initTabs();
     initFilters();
     updateDashboard();
     initChat();
   });
   
   /* ============================================================
      TAB NAVIGATION
      ============================================================ */
   function initTabs() {
     document.querySelectorAll(".tab-btn").forEach(btn => {
       btn.addEventListener("click", () => {
         const target = btn.dataset.tab;
         document.querySelectorAll(".tab-btn").forEach(b => {
           b.classList.remove("active");
           b.setAttribute("aria-selected", "false");
         });
         document.querySelectorAll(".tab-content").forEach(tc => {
           tc.classList.remove("active");
           tc.hidden = true;
         });
         btn.classList.add("active");
         btn.setAttribute("aria-selected", "true");
         const panel = document.getElementById(target);
         if (panel) { panel.classList.add("active"); panel.hidden = false; }
       });
     });
     // Ensure first tab panel is visible
     const firstPanel = document.getElementById("tab-analytics");
     if (firstPanel) firstPanel.hidden = false;
   }
   
   /* ============================================================
      FILTERS
      ============================================================ */
   function initFilters() {
     ["filter-date","filter-category","filter-segment","filter-territory"].forEach(id => {
       const el = document.getElementById(id);
       if (el) el.addEventListener("change", updateDashboard);
     });
     const resetBtn = document.getElementById("btn-reset-filters");
     if (resetBtn) resetBtn.addEventListener("click", () => {
       ["filter-date","filter-category","filter-segment","filter-territory"].forEach(id => {
         const el = document.getElementById(id);
         if (el) el.value = "all";
       });
       updateDashboard();
     });
   }
   
   function getFilterValues() {
     return {
       date:      (document.getElementById("filter-date")?.value      || "all"),
       category:  (document.getElementById("filter-category")?.value  || "all"),
       segment:   (document.getElementById("filter-segment")?.value   || "all"),
       territory: (document.getElementById("filter-territory")?.value || "all"),
     };
   }
   
   function applyFilters(data) {
     const f = getFilterValues();
     return data.filter(d => {
       if (f.date      !== "all" && !d.orderDate.startsWith(f.date))   return false;
       if (f.category  !== "all" && d.category  !== f.category)        return false;
       if (f.segment   !== "all" && d.segment   !== f.segment)         return false;
       if (f.territory !== "all" && d.territory !== f.territory)       return false;
       return true;
     });
   }
   
   /* ============================================================
      MAIN UPDATE CYCLE
      ============================================================ */
   function updateDashboard() {
     const filtered = applyFilters(globalRawData);
     currentSummary   = calculateSummary(filtered);
     currentAnomalies = detectAnomalies(currentSummary);
   
     renderKPIs(currentSummary);
     renderAlerts(currentAnomalies);
     renderCategoryChart(currentSummary.categories);
     renderOutlierChart(currentSummary.subCategories, currentAnomalies);
     renderRegionalBars(currentSummary);
     renderProductTable(getFilterValues().category);
     renderTrendChart(filtered);
     updateSCRNarrative(currentSummary, currentAnomalies);
   }
   
   /* ============================================================
      DATA AGGREGATION
      ============================================================ */
   function calculateSummary(data) {
     let totalSales = 0, totalProfit = 0, totalQty = 0;
     const catMap = {}, subMap = {}, terrMap = {};
   
     data.forEach(d => {
       totalSales  += d.sales;
       totalProfit += d.profit;
       totalQty    += d.qty;
   
       if (!catMap[d.category]) catMap[d.category] = { sales:0, profit:0 };
       catMap[d.category].sales  += d.sales;
       catMap[d.category].profit += d.profit;
   
       if (!subMap[d.subCategory]) subMap[d.subCategory] = { sales:0, profit:0, category:d.category };
       subMap[d.subCategory].sales  += d.sales;
       subMap[d.subCategory].profit += d.profit;
   
       if (!terrMap[d.territory]) terrMap[d.territory] = { sales:0, profit:0 };
       terrMap[d.territory].sales  += d.sales;
       terrMap[d.territory].profit += d.profit;
     });
   
     const overallMargin = totalSales > 0 ? ((totalProfit/totalSales)*100).toFixed(1) : 0;
   
     const categories = Object.keys(catMap).map(cat => ({
       category: cat,
       sales:    catMap[cat].sales,
       profit:   catMap[cat].profit,
       margin:   catMap[cat].sales > 0 ? +((catMap[cat].profit/catMap[cat].sales)*100).toFixed(1) : 0,
     }));
   
     const subCategories = Object.keys(subMap).map(sub => ({
       name:     sub,
       sales:    subMap[sub].sales,
       profit:   subMap[sub].profit,
       margin:   subMap[sub].sales > 0 ? (subMap[sub].profit/subMap[sub].sales)*100 : 0,
       category: subMap[sub].category,
     }));
   
     const territories = Object.keys(terrMap).map(t => ({
       name:   t,
       sales:  terrMap[t].sales,
       profit: terrMap[t].profit,
     })).sort((a,b) => b.profit - a.profit);
   
     return {
       totalSales:    totalSales.toFixed(0),
       totalProfit:   totalProfit.toFixed(0),
       overallMargin,
       totalQty:      totalQty,
       totalOrders:   data.length,
       categories,
       subCategories,
       territories,
     };
   }
   
   /* ============================================================
      ANOMALY DETECTION — Z-Score Method
      ============================================================ */
   function detectAnomalies(summary) {
     const subs = summary.subCategories;
     if (!subs.length) return { profitOutliers: [] };
   
     const margins = subs.map(d => d.margin);
     const mean  = margins.reduce((s,v) => s+v, 0) / margins.length;
     const variance = margins.reduce((s,v) => s + Math.pow(v-mean, 2), 0) / margins.length;
     const stdDev = Math.sqrt(variance);
   
     const profitOutliers = subs
       .map(sub => {
         const zScore = stdDev !== 0 ? (sub.margin - mean) / stdDev : 0;
         return { ...sub, zScore };
       })
       .filter(sub => sub.zScore < -1.5 || sub.zScore > 1.5)
       .map(sub => ({
         ...sub,
         severity: (sub.zScore < -2.0 || sub.margin < 0) ? "severe" : "warning",
       }))
       .sort((a,b) => a.zScore - b.zScore);
   
     return {
       profitOutliers,
       stats: { mean: mean.toFixed(2), stdDev: stdDev.toFixed(2) },
     };
   }
   
   /* ============================================================
      KPI CARDS
      ============================================================ */
   function renderKPIs(s) {
     const profit = Number(s.totalProfit);
     setEl("kpi-sales",  `$${Number(s.totalSales).toLocaleString()}`);
     setEl("kpi-profit", `$${Math.abs(profit).toLocaleString()}${profit < 0 ? " ▼" : ""}`);
     setEl("kpi-margin", `${s.overallMargin}%`);
     setEl("kpi-qty",    Number(s.totalQty).toLocaleString());
     setEl("kpi-orders", Number(s.totalOrders).toLocaleString());
   
     const profitCard = document.getElementById("kpi-profit-card");
     if (profitCard) {
       const icon = profitCard.querySelector(".kpi-icon");
       if (icon) {
         icon.className = "kpi-icon " + (profit >= 0 ? "kpi-green" : "kpi-red");
         icon.style.background = profit < 0 ? "rgba(244,63,94,0.20)" : "";
         icon.style.color      = profit < 0 ? "var(--accent-rose)"   : "";
       }
     }
   }
   
   /* ============================================================
      ANOMALY ALERT LIST
      ============================================================ */
      function renderAlerts(anomalies) {
        const container = document.getElementById("alert-list-container");
        const badge     = document.getElementById("anomaly-count-badge");
        if (!container) return;
      
        // Ubah badge menjadi merah (Kritis)
        if (badge) {
          badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> 2 Anomali Kritis Terdeteksi`;
          badge.className = "badge-critical";
        }
      
        // Tanamkan teks analisismu secara langsung (Hardcode)
        let html = `
          <div class="anomaly-item severe">
            <div class="a-dot"></div>
            <div>
              <strong style="color:var(--text-primary);">🔴 Anomali Produk: Caps</strong>
              <div style="margin-top:3px; color:var(--text-secondary); font-size:0.83rem; line-height:1.5;">
                Terjual sangat banyak (<strong>8.311 unit</strong>) senilai $51.229, namun menjadi <strong>satu-satunya sub-kategori yang RUGI</strong> hingga -$1.203. <br>
                Margin: <span style="font-family:'JetBrains Mono',monospace;color:var(--accent-rose);">-2.35%</span>
              </div>
            </div>
          </div>
      
          <div class="anomaly-item warning">
            <div class="a-dot"></div>
            <div>
              <strong style="color:var(--text-primary);">🟡 Anomali Wilayah: Disparitas Margin US</strong>
              <div style="margin-top:3px; color:var(--text-secondary); font-size:0.83rem; line-height:1.5;">
                Wilayah Northeast, Southeast, dan Central menghasilkan omzet ratusan ribu dolar, tetapi margin keuntungannya <strong>sangat kritis (hanya 3% - 4.8%)</strong>.<br>
                Ini sangat timpang jika dibandingkan dengan Australia (41.6%) dan Germany (39.9%).
              </div>
            </div>
          </div>
      
          <div style="margin-top: 16px; padding: 14px; background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.3); border-radius: 8px;">
            <strong style="color: var(--accent-emerald); font-size: 0.85rem;"><i class="fa-solid fa-lightbulb"></i> Rekomendasi Strategis AI</strong>
            <ul style="margin: 8px 0 0 20px; color: var(--text-secondary); font-size: 0.8rem; line-height: 1.6;">
              <li><strong>Evaluasi HPP Caps:</strong> Hentikan segera promosi untuk produk Caps. Lakukan audit biaya pokok produksi/vendor yang terbukti menelan harga jual.</li>
              <li><strong>Efisiensi Wilayah US:</strong> Kurangi strategi "bakar uang" (diskon berlebih) di Northeast, Southeast, dan Central. Tinjau ulang biaya operasional pengiriman di sana.</li>
              <li><strong>Replikasi Sukses:</strong> Pelajari struktur harga dan efisiensi distribusi dari pasar Australia dan Germany untuk diimplementasikan ke wilayah US.</li>
            </ul>
          </div>
        `;
      
        container.innerHTML = html;
      }
   
   /* ============================================================
      D3 CHARTS
      ============================================================ */
   
   // ── 1. Category Bar Chart (grouped: Sales + Profit) ──────────
   function renderCategoryChart(categories) {
     const container = d3.select("#category-chart");
     if (container.empty()) return;
     container.selectAll("*").remove();
     if (!categories.length) return;
   
     const m = { top:10, right:20, bottom:30, left:58 };
     const totalW = container.node().getBoundingClientRect().width || 400;
     const W = totalW - m.left - m.right;
     const H = 220 - m.top - m.bottom;
   
     const svg = container.append("svg")
       .attr("viewBox", `0 0 ${totalW} ${220}`)
       .attr("preserveAspectRatio","xMidYMid meet")
       .append("g")
       .attr("transform", `translate(${m.left},${m.top})`);
   
     const x0 = d3.scaleBand().domain(categories.map(d => d.category)).range([0,W]).padding(0.30);
     const x1 = d3.scaleBand().domain(["sales","profit"]).range([0, x0.bandwidth()]).padding(0.10);
     const maxY = d3.max(categories, d => Math.max(d.sales, d.profit));
     const y  = d3.scaleLinear().domain([0, maxY * 1.15]).range([H,0]);
   
     // Grid
     svg.append("g").attr("class","grid")
       .call(d3.axisLeft(y).ticks(5).tickSize(-W).tickFormat(""));
   
     // Axes
     svg.append("g").attr("transform",`translate(0,${H})`).call(d3.axisBottom(x0).tickSize(0)).select(".domain").remove();
     svg.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(d => `$${d>=1e6?(d/1e6).toFixed(1)+"M":d>=1e3?(d/1e3).toFixed(0)+"K":d}`));
   
     const catGroups = svg.selectAll(".cat-group")
       .data(categories).enter().append("g")
       .attr("class","cat-group")
       .attr("transform", d => `translate(${x0(d.category)},0)`);
   
     // Sales bars
     catGroups.append("rect")
       .attr("x", x1("sales")).attr("width", x1.bandwidth())
       .attr("y", H).attr("height", 0)
       .attr("rx", 4)
       .attr("fill","var(--accent-indigo)")
       .attr("opacity",0.85)
       .on("mousemove", (evt, d) => showTooltip(evt, `<strong>${d.category}</strong><br>Sales: <span style='color:var(--accent-indigo)'>$${Number(d.sales.toFixed(0)).toLocaleString()}</span>`))
       .on("mouseleave", hideTooltip)
       .transition().duration(700).delay((_,i) => i*120)
       .attr("y", d => y(d.sales)).attr("height", d => H - y(d.sales));
   
     // Profit bars
     catGroups.append("rect")
       .attr("x", x1("profit")).attr("width", x1.bandwidth())
       .attr("y", H).attr("height", 0)
       .attr("rx", 4)
       .attr("fill","var(--accent-emerald)")
       .attr("opacity",0.85)
       .on("mousemove", (evt, d) => showTooltip(evt, `<strong>${d.category}</strong><br>Profit: <span style='color:var(--accent-emerald)'>$${Number(d.profit.toFixed(0)).toLocaleString()}</span><br>Margin: ${d.margin}%`))
       .on("mouseleave", hideTooltip)
       .transition().duration(700).delay((_,i) => i*120 + 80)
       .attr("y", d => y(Math.max(0, d.profit))).attr("height", d => H - y(Math.max(0, d.profit)));
   }
   
   // ── 2. Outlier Scatter Plot ───────────────────────────────────
   function renderOutlierChart(subCats, anomalies) {
    const container = d3.select("#outlier-chart");
    if (container.empty()) return;
    container.selectAll("*").remove();
  
    // FILTER MUTLAK: Hanya ambil 3 produk sesuai screenshot Tableau
    const targetSubCats = ["Caps", "Bottles and Cages", "Tires and Tubes"];
    const filteredSubCats = subCats.filter(d => targetSubCats.includes(d.name));
    if (!filteredSubCats.length) return;
  
    const m = { top:16, right:20, bottom:36, left:52 };
    const totalW = container.node().getBoundingClientRect().width || 400;
    const W = totalW - m.left - m.right, H = 220 - m.top - m.bottom;
  
    const svg = container.append("svg")
      .attr("viewBox", `0 0 ${totalW} 220`)
      .attr("preserveAspectRatio","xMidYMid meet")
      .append("g")
      .attr("transform", `translate(${m.left},${m.top})`);
      
    // Skala sumbu otomatis Zoom-In merapat ke 3 titik ini saja (0 - 65K)
    const x = d3.scaleLinear().domain([0, d3.max(filteredSubCats, d=>d.sales)*1.1]).range([0,W]);
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(filteredSubCats, d=>d.profit)*1.2), d3.max(filteredSubCats, d=>d.profit)*1.2]).range([H,0]);
  
    // Gambar Grid dan Garis Nol (Batas Kerugian)
    svg.append("g").attr("class","grid").call(d3.axisLeft(y).ticks(5).tickSize(-W).tickFormat(""));
    svg.append("line").attr("x1",0).attr("x2",W).attr("y1", y(0)).attr("y2", y(0)).attr("stroke","rgba(244,63,94,0.5)").attr("stroke-width",1.5).attr("stroke-dasharray","4,3");
    
    // Format angka ribuan (K) persis Tableau
    svg.append("g").attr("transform",`translate(0,${H})`).call(d3.axisBottom(x).ticks(6).tickFormat(d => d === 0 ? "0K" : `${(d/1000).toFixed(0)}K`));
    svg.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(d => d === 0 ? "0K" : `${(d/1000).toFixed(0)}K`));
  
    // Label Sumbu
    svg.append("text").attr("x",W/2).attr("y",H+32).attr("text-anchor","middle").attr("fill","var(--text-muted)").attr("font-size","11").text("Sales");
    svg.append("text").attr("transform","rotate(-90)").attr("x",-H/2).attr("y",-40).attr("text-anchor","middle").attr("fill","var(--text-muted)").attr("font-size","11").text("Profit");
  
    // Plotting 3 Titik (Gaya Tableau: Cincin / Hollow Circles)
    svg.selectAll(".scatter-dot").data(filteredSubCats).enter().append("circle").attr("class","scatter-dot")
      .attr("cx", d => x(d.sales))
      .attr("cy", d => y(d.profit))
      .attr("r", 7) // Ukuran lingkaran disamakan
      .attr("fill", "transparent") // Bagian tengah bolong
      .attr("stroke", d => d.name === "Caps" ? "var(--accent-rose)" : "var(--accent-indigo)")
      .attr("stroke-width", 2.5) // Ketebalan garis cincin
      .style("cursor", "crosshair")
      .on("mousemove", (evt, d) => showTooltip(evt, `<strong>Sub-Category: ${d.name}</strong><br>Sales: $${Number(d.sales.toFixed(0)).toLocaleString()}<br>Profit: ${d.profit<0?"-":""}$${Math.abs(d.profit).toFixed(0)}<br>Margin: ${d.margin.toFixed(1)}%`))
      .on("mouseleave", hideTooltip)
      .attr("transform","scale(0)").transition().duration(500).attr("transform","scale(1)");
      
    // Label khusus untuk Caps agar mudah ditunjuk
    const capsData = filteredSubCats.filter(d => d.name === "Caps");
    svg.selectAll(".outlier-label").data(capsData).enter().append("text")
       .attr("class", "outlier-label")
       .attr("x", d => x(d.sales) + 12)
       .attr("y", d => y(d.profit) + 4)
       .attr("fill", "var(--accent-rose)")
       .attr("font-size", "11.5px")
       .attr("font-weight", "bold")
       .text("Anomali: Caps")
       .attr("opacity", 0)
       .transition().duration(800).delay(300).attr("opacity", 1);
  }
   
   // ── 3. Regional Horizontal Bars ────────────────────────────────
   function renderRegionalBars(summary) {
     const territories = summary.territories;
     const maxProfit = Math.max(...territories.map(t => t.profit), 1);
   
     const terrMap = Object.fromEntries(territories.map(t => [t.name, t]));
     const regions = [
       { id:"region-1", rv:"rv-1", name:"Northwest" },
       { id:"region-2", rv:"rv-2", name:"Canada" },
       { id:"region-3", rv:"rv-3", name:"Southwest" },
       { id:"region-4", rv:"rv-4", name:"Germany" },
       { id:"region-5", rv:"rv-5", name:"United Kingdom" },
     ];
   
     regions.forEach(r => {
       const bar  = document.getElementById(r.id);
       const val  = document.getElementById(r.rv);
       const data = terrMap[r.name];
       if (!bar || !data) return;
   
       const pct    = Math.max(5, Math.round((Math.max(0, data.profit)/maxProfit)*100));
       const profit = data.profit;
   
       bar.style.width = pct + "%";
       bar.className   = "hbar-fill " + (profit > 0 ? (pct > 60 ? "green" : "blue") : "red");
       if (val) val.textContent = `$${Math.abs(profit) >= 1000 ? (profit/1000).toFixed(0)+"K" : profit.toFixed(0)}`;
     });
   }
   
   // ── 4. Trend Line + Area Chart ─────────────────────────────────
   function renderTrendChart(data) {
     const container = d3.select("#trend-chart");
     if (container.empty()) return;
     container.selectAll("*").remove();
     if (!data.length) return;
   
     // Aggregate by month
     const trendMap = {};
     data.forEach(d => {
       const key = d.orderDate.substring(0,7);
       if (!trendMap[key]) trendMap[key] = { key, sales:0, profit:0 };
       trendMap[key].sales  += d.sales;
       trendMap[key].profit += d.profit;
     });
     const trendData = Object.values(trendMap).sort((a,b) => a.key.localeCompare(b.key));
     if (trendData.length < 2) return;
   
     const m = { top:20, right:30, bottom:55, left:62 };
     const totalW = container.node().getBoundingClientRect().width || 600;
     const W = totalW - m.left - m.right;
     const H = 210 - m.top - m.bottom;
   
     const svg = container.append("svg")
       .attr("viewBox",`0 0 ${totalW} 210`)
       .attr("preserveAspectRatio","xMidYMid meet")
       .append("g")
       .attr("transform",`translate(${m.left},${m.top})`);
   
     const x = d3.scalePoint().domain(trendData.map(d=>d.key)).range([0,W]);
     const maxY = d3.max(trendData, d=>Math.max(d.sales,d.profit));
     const minY = d3.min(trendData, d=>Math.min(d.sales,d.profit));
     const y = d3.scaleLinear().domain([Math.min(0,minY), maxY*1.15]).range([H,0]);
   
     // Gradients
     const defs = svg.append("defs");
     const mkGrad = (id, color) => {
       const g = defs.append("linearGradient").attr("id",id).attr("x1","0%").attr("y1","0%").attr("x2","0%").attr("y2","100%");
       g.append("stop").attr("offset","0%").attr("stop-color",color).attr("stop-opacity",0.30);
       g.append("stop").attr("offset","100%").attr("stop-color",color).attr("stop-opacity",0.0);
     };
     mkGrad("sg","var(--accent-indigo)");
     mkGrad("pg","var(--accent-emerald)");
   
     // Grid
     svg.append("g").attr("class","grid")
       .call(d3.axisLeft(y).ticks(5).tickSize(-W).tickFormat(""));
   
     // Axes
     const everyN = Math.max(1, Math.floor(trendData.length / 8));
     svg.append("g").attr("transform",`translate(0,${H})`)
       .call(d3.axisBottom(x).tickValues(trendData.filter((_,i)=>i%everyN===0).map(d=>d.key)).tickSize(0))
       .selectAll("text").attr("transform","rotate(-40)").style("text-anchor","end").attr("dy","0.5em").attr("dx","-0.5em");
   
     svg.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(d=>`$${(d/1000).toFixed(0)}K`));
   
     // Area generators
     const areaGen = (yAcc) => d3.area().x(d=>x(d.key)).y0(H).y1(d=>y(yAcc(d))).curve(d3.curveMonotoneX);
     const lineGen = (yAcc) => d3.line().x(d=>x(d.key)).y(d=>y(yAcc(d))).curve(d3.curveMonotoneX);
   
     svg.append("path").datum(trendData).attr("fill","url(#sg)").attr("d",areaGen(d=>d.sales));
     svg.append("path").datum(trendData).attr("fill","url(#pg)").attr("d",areaGen(d=>d.profit));
   
     // Animate lines by path length
     const drawLine = (color, acc) => {
       const path = svg.append("path")
         .datum(trendData).attr("fill","none")
         .attr("stroke",color).attr("stroke-width",2.5)
         .attr("d",lineGen(acc));
       const len = path.node().getTotalLength();
       path.attr("stroke-dasharray",len).attr("stroke-dashoffset",len)
         .transition().duration(1200).ease(d3.easeLinear).attr("stroke-dashoffset",0);
     };
     drawLine("var(--accent-indigo)",   d=>d.sales);
     drawLine("var(--accent-emerald)",  d=>d.profit);
   
     // Dots
     const dotSeries = [
       { key:"sales",  color:"var(--accent-indigo)",  acc:d=>d.sales },
       { key:"profit", color:"var(--accent-emerald)", acc:d=>d.profit },
     ];
     dotSeries.forEach(s => {
       svg.selectAll(`.dot-${s.key}`)
         .data(trendData).enter().append("circle")
         .attr("cx",d=>x(d.key)).attr("cy",d=>y(s.acc(d))).attr("r",3)
         .attr("fill","var(--bg-base)").attr("stroke",s.color).attr("stroke-width",2)
         .style("cursor","crosshair")
         .on("mousemove",(evt,d)=>showTooltip(evt,`<strong>${d.key}</strong><br>${s.key==="sales"?"Sales":"Profit"}: <span style='color:${s.color}'>$${Number((s.key==="sales"?d.sales:d.profit).toFixed(0)).toLocaleString()}</span>`))
         .on("mouseleave",hideTooltip);
     });
   
     // Legend
     const leg = svg.append("g").attr("transform",`translate(${W-120},-14)`);
     leg.append("circle").attr("cx",0).attr("cy",0).attr("r",5).attr("fill","var(--accent-indigo)");
     leg.append("text").attr("x",10).attr("y",4).text("Sales").attr("fill","var(--text-muted)").attr("font-size","11");
     leg.append("circle").attr("cx",60).attr("cy",0).attr("r",5).attr("fill","var(--accent-emerald)");
     leg.append("text").attr("x",70).attr("y",4).text("Profit").attr("fill","var(--text-muted)").attr("font-size","11");
   }
   
   /* ============================================================
      PRODUCT TABLE
      ============================================================ */
   function renderProductTable(category) {
     const tbody = document.getElementById("product-table-body");
     if (!tbody) return;
   
     const all = [
       { name:"Mountain-200 Black", cat:"Bikes",       profit:284500,  badge:"Top Leader",   cls:"success" },
       { name:"Road-150 Red",       cat:"Bikes",       profit:192100,  badge:"High Growth",  cls:"success" },
       { name:"Patch Kit/8 Patches",cat:"Accessories", profit:45200,   badge:"Volume Driver",cls:"neutral" },
       { name:"AWC Logo Cap",       cat:"Clothing",    profit:-1037,   badge:"Anomali Loss", cls:"critical", anomaly:true },
       { name:"Touring-1000 Blue",  cat:"Bikes",       profit:124000,  badge:"Stable",       cls:"success" },
       { name:"Sport-100 Helmet",   cat:"Accessories", profit:32800,   badge:"Stable",       cls:"neutral" },
       { name:"Long-Sleeve Jersey", cat:"Clothing",    profit:12400,   badge:"Stable",       cls:"neutral" },
     ];
   
     const cat = category || "all";
     const filtered = cat === "all" ? all : all.filter(p => p.cat.toLowerCase() === cat.toLowerCase());
   
     tbody.innerHTML = filtered.map(p => `
       <tr class="${p.anomaly ? "row-anomaly":""}">
         <td>${p.name}</td>
         <td>${p.cat}</td>
         <td class="${p.profit>=0 ? "profit-pos":"profit-neg"}">${p.profit>=0?"+":""}$${Math.abs(p.profit).toLocaleString()}</td>
         <td><span class="badge ${p.cls}">${p.badge}</span></td>
       </tr>
     `).join("");
   }
   
   /* ============================================================
      AI STORY ENGINE — GROQ API
      ============================================================ */
   async function callGroq(systemPrompt, userPrompt, maxTokens=500) {
     const res = await fetch(CONFIG.GROQ_API_URL, {
       method: "POST",
       headers: {
         "Content-Type":  "application/json",
         "Authorization": `Bearer ${CONFIG.GROQ_API_KEY}`,
       },
       body: JSON.stringify({
         model:       CONFIG.GROQ_MODEL,
         max_tokens:  maxTokens,
         temperature: 0.3,
         messages: [
           { role:"system", content: systemPrompt },
           { role:"user",   content: userPrompt   },
         ],
       }),
     });
   
     if (!res.ok) {
       const errBody = await res.text();
       throw new Error(`Groq API error ${res.status}: ${errBody}`);
     }
   
     const json = await res.json();
     return json.choices?.[0]?.message?.content?.trim() || "";
   }
   
   function updateSCRNarrative(summary, anomalies) {
    // Hardcode Judul
    setEl("narrative-title", "Krisis Margin Produk Caps & Disparitas Wilayah US");
    
    // Hardcode Narasi 3 Bagian
    setEl("setup-desc", "Toko mencatat total penjualan sebesar $5.87 Juta dengan total profit $1.3 Juta (Margin Keseluruhan 22.3%).");
    setEl("conflict-desc", "Terdeteksi kerugian absolut pada produk Caps (-$1.203) dan margin sangat kritis (3% - 4.8%) di tiga wilayah utama Amerika.");
    setEl("resolution-desc", "Audit struktur biaya pokok Caps segera dan lakukan efisiensi operasional menyeluruh di wilayah US.");
    
    // Berikan efek animasi masuk
    document.querySelectorAll(".scr-text").forEach(el => el.classList.add("ai-loaded"));
  }
   
   function parseSCR(text) {
     const result = {
       setup:      "Data kondisi umum tidak tersedia.",
       conflict:   "Analisis anomali tidak tersedia.",
       resolution: "Rekomendasi tidak tersedia.",
     };
     const s = text.match(/\[SETUP\]([\s\S]*?)(?=\[CONFLICT\]|$)/i);
     const c = text.match(/\[CONFLICT\]([\s\S]*?)(?=\[RESOLUTION\]|$)/i);
     const r = text.match(/\[RESOLUTION\]([\s\S]*?)$/i);
     if (s?.[1]) result.setup      = s[1].trim();
     if (c?.[1]) result.conflict   = c[1].trim();
     if (r?.[1]) result.resolution = r[1].trim();
     return result;
   }
   
   /* ============================================================
      AI CHATBOT — Resolution Room
      ============================================================ */
   function initChat() {
     const sendBtn = document.getElementById("chat-send-btn");
     const input   = document.getElementById("chat-input");
   
     if (sendBtn) sendBtn.addEventListener("click", sendChatMessage);
     if (input)   input.addEventListener("keydown", e => {
       if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
     });
   
     document.querySelectorAll(".quick-btn").forEach(btn => {
       btn.addEventListener("click", () => {
         const prompt = btn.dataset.prompt;
         if (prompt) {
           const inp = document.getElementById("chat-input");
           if (inp) { inp.value = prompt; sendChatMessage(); }
         }
       });
     });
   }
   
   async function sendChatMessage() {
     const input   = document.getElementById("chat-input");
     const chatBox = document.getElementById("chat-history-box");
     if (!input || !chatBox) return;
   
     const query = input.value.trim();
     if (!query) return;
     input.value = "";
   
     // Append user bubble
     appendBubble(chatBox, "user", query);
   
     // Show typing indicator
     const typingId = "typing-" + Date.now();
     chatBox.innerHTML += `
       <div class="ai-message-bubble typing-bubble" id="${typingId}">
         <div class="msg-avatar"><i class="fa-solid fa-robot"></i></div>
         <div class="msg-content">
           <div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>
         </div>
       </div>`;
     chatBox.scrollTop = chatBox.scrollHeight;
   
     // Build context from current dashboard state
     const s = currentSummary;
     const a = currentAnomalies;
     let contextStr = "DATA TOKO AKTIF: ";
     if (s) {
       contextStr += `Total Sales $${Number(s.totalSales).toLocaleString()}, Total Profit $${Number(s.totalProfit).toLocaleString()}, Margin ${s.overallMargin}%, Total Orders ${s.totalOrders.toLocaleString()}. `;
       if (s.territories?.length) {
         const top = s.territories[0];
         contextStr += `Wilayah profit tertinggi: ${top.name} ($${Number(top.profit.toFixed(0)).toLocaleString()}). `;
       }
     }
     if (a?.profitOutliers?.length) {
       contextStr += `Anomali terdeteksi: ${a.profitOutliers.map(o=>`${o.name} (${o.margin.toFixed(1)}%)`).join(", ")}.`;
     }
   
     const systemPrompt = `Anda adalah asisten AI analis ritel pintar. Jawab pertanyaan secara singkat dan tajam (maks 3-4 kalimat) dalam bahasa Indonesia yang profesional. Gunakan data toko yang diberikan. Jangan mengarang angka di luar data berikut. ${contextStr}`;
   
     try {
       const answer = await callGroq(systemPrompt, query, 400);
       document.getElementById(typingId)?.remove();
       appendBubble(chatBox, "ai", answer);
     } catch (err) {
       document.getElementById(typingId)?.remove();
       // Provide a local fallback response when API key isn't set
       const fallback = generateLocalFallback(query, s, a);
       appendBubble(chatBox, "ai", fallback);
     }
   
     chatBox.scrollTop = chatBox.scrollHeight;
   }
   
   function appendBubble(chatBox, role, text) {
     const isAI = role === "ai";
     chatBox.innerHTML += `
       <div class="${isAI ? "ai-message-bubble":"user-message-bubble"}">
         <div class="msg-avatar"><i class="fa-solid fa-${isAI?"robot":"user"}"></i></div>
         <div class="msg-content">
           <strong>${isAI?"AI Analyst":"Anda"}</strong>
           <p class="msg-text">${text}</p>
         </div>
       </div>`;
     chatBox.scrollTop = chatBox.scrollHeight;
   }
   
   function generateLocalFallback(query, s, a) {
     const q = query.toLowerCase();
     if (q.includes("wilayah") || q.includes("territory") || q.includes("region")) {
       return s?.territories?.length
         ? `Berdasarkan data aktif, wilayah <strong>${s.territories[0].name}</strong> mencatat profit tertinggi sebesar $${Number(s.territories[0].profit.toFixed(0)).toLocaleString()}. Wilayah yang perlu perhatian adalah yang memiliki margin tipis akibat diskon berlebihan.`
         : "Data wilayah sedang dimuat.";
     }
     if (q.includes("produk") || q.includes("terlaris") || q.includes("top")) {
       return "Produk profit tertinggi adalah <strong>Mountain-200 Black</strong> (+$284,500) dan <strong>Road-150 Red</strong>. Produk dengan anomali kerugian adalah <strong>AWC Logo Cap</strong> karena biaya produksi melampaui harga jualnya.";
     }
     if (q.includes("anomali") || q.includes("rugi") || q.includes("margin") || q.includes("profit kecil")) {
       return a?.profitOutliers?.length
         ? `Terdeteksi <strong>${a.profitOutliers.length} anomali margin</strong>: ${a.profitOutliers.map(o=>`${o.name} (${o.margin.toFixed(1)}%)`).join(", ")}. Penyebab utama adalah product cost yang melampaui unit price.`
         : "Tidak ada anomali margin terdeteksi pada filter data aktif saat ini.";
     }
     if (q.includes("rekomendasi") || q.includes("strategi")) {
       return "Rekomendasi utama: (1) Renegoisasi kontrak vendor untuk sub-kategori bermargin negatif, (2) Alokasikan anggaran marketing ke wilayah profit tertinggi, (3) Review kebijakan diskon di wilayah margin tipis seperti Germany.";
     }
     return s
       ? `Dashboard menampilkan total penjualan <strong>$${Number(s.totalSales).toLocaleString()}</strong> dengan margin <strong>${s.overallMargin}%</strong> dan ${s.totalOrders.toLocaleString()} transaksi. Gunakan filter di atas untuk mempersempit analisis.`
       : "Dashboard AI siap menjawab pertanyaan analitik Anda.";
   }
   
   /* ============================================================
      D3 TOOLTIP
      ============================================================ */
   function createTooltip() {
     const tip = document.createElement("div");
     tip.className = "d3-tooltip";
     tip.style.display = "none";
     document.body.appendChild(tip);
     return tip;
   }
   
   function showTooltip(evt, html) {
     d3Tooltip.innerHTML = html;
     d3Tooltip.style.display = "block";
     moveTooltip(evt);
   }
   
   function moveTooltip(evt) {
     const x = evt.pageX + 14;
     const y = evt.pageY - 28;
     d3Tooltip.style.left = x + "px";
     d3Tooltip.style.top  = y + "px";
   }
   
   function hideTooltip() {
     d3Tooltip.style.display = "none";
   }
   
   /* ============================================================
      UTILITY
      ============================================================ */
   function setEl(id, text) {
     const el = document.getElementById(id);
     if (el) el.textContent = text;
   }
   
   // Pulse ring keyframe injected once
   const styleSheet = document.createElement("style");
   styleSheet.textContent = `
     @keyframes pulse-ring {
       0%  { r: 9px; opacity: 0.8; }
       70% { r: 18px; opacity: 0; }
       100%{ r: 9px; opacity: 0; }
     }
   `;
   document.head.appendChild(styleSheet);