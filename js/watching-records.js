(function (root) {
  "use strict";

  var DEFAULT_DATA_URL = "data/watching/viewing-records.json";

  var CATEGORY_LABELS = {
    film: "映画",
    drama: "ドラマ",
    anime: "アニメ"
  };

  var FILTER_OPTIONS = [
    { value: "all", label: "すべて" },
    { value: "film", label: "映画" },
    { value: "drama", label: "ドラマ" },
    { value: "anime", label: "アニメ" }
  ];

  var DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

  /**
   * タイムゾーンに依存せず YYYY-MM-DD を暦日オブジェクトへ分解する。
   * @param {unknown} value
   * @returns {{ year: number, month: number, day: number, raw: string } | null}
   */
  function parseCalendarDate(value) {
    if (typeof value !== "string") {
      return null;
    }

    var match = DATE_PATTERN.exec(value.trim());
    if (!match) {
      return null;
    }

    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }

    return {
      year: year,
      month: month,
      day: day,
      raw: match[1] + "-" + match[2] + "-" + match[3]
    };
  }

  /**
   * 公開JSONを検証・正規化して表示用レコード配列へ変換する。
   * @param {unknown} payload
   * @returns {{ ok: true, items: Array<object> } | { ok: false }}
   */
  function normalizeViewingDocument(payload) {
    if (!payload || typeof payload !== "object") {
      return { ok: false };
    }

    if (!Array.isArray(payload.titles) || !Array.isArray(payload.records)) {
      return { ok: false };
    }

    var titlesById = new Map();
    for (var i = 0; i < payload.titles.length; i += 1) {
      var titleItem = payload.titles[i];
      if (
        !titleItem ||
        typeof titleItem !== "object" ||
        typeof titleItem.id !== "string" ||
        !titleItem.id ||
        typeof titleItem.title !== "string" ||
        !titleItem.title.trim() ||
        !Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, titleItem.category)
      ) {
        continue;
      }

      titlesById.set(titleItem.id, {
        id: titleItem.id,
        title: titleItem.title.trim(),
        originalTitle:
          typeof titleItem.originalTitle === "string" && titleItem.originalTitle.trim()
            ? titleItem.originalTitle.trim()
            : null,
        category: titleItem.category,
        year:
          typeof titleItem.year === "number" && Number.isInteger(titleItem.year)
            ? titleItem.year
            : null
      });
    }

    var items = [];
    for (var j = 0; j < payload.records.length; j += 1) {
      var record = payload.records[j];
      if (!record || typeof record !== "object") {
        continue;
      }

      var id = typeof record.id === "string" ? record.id : "";
      var titleId = typeof record.titleId === "string" ? record.titleId : "";
      var date = parseCalendarDate(record.watchedOn);
      var linkedTitle = titlesById.get(titleId);

      if (!id || !date || !linkedTitle) {
        continue;
      }

      var season =
        typeof record.season === "string" && record.season.trim()
          ? record.season.trim()
          : null;
      var episode =
        typeof record.episode === "string" && record.episode.trim()
          ? record.episode.trim()
          : null;

      items.push({
        id: id,
        titleId: titleId,
        watchedOn: date.raw,
        watchedYear: date.year,
        watchedMonth: date.month,
        watchedDay: date.day,
        title: linkedTitle.title,
        originalTitle: linkedTitle.originalTitle,
        category: linkedTitle.category,
        categoryLabel: CATEGORY_LABELS[linkedTitle.category],
        titleYear: linkedTitle.year,
        season: linkedTitle.category === "film" ? null : season,
        episode: linkedTitle.category === "film" ? null : episode
      });
    }

    items.sort(function (left, right) {
      if (left.watchedOn !== right.watchedOn) {
        return left.watchedOn < right.watchedOn ? 1 : -1;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

    return { ok: true, items: items };
  }

  /**
   * 記録に含まれる年を新しい順で返す。
   * @param {Array<object>} items
   * @returns {Array<number>}
   */
  function extractAvailableYears(items) {
    var seen = new Set();
    for (var i = 0; i < items.length; i += 1) {
      seen.add(items[i].watchedYear);
    }
    return Array.from(seen).sort(function (a, b) {
      return b - a;
    });
  }

  /**
   * 指定年と種別で絞り込み、月別（新しい月順）にグループ化する。
   * @param {Array<object>} items
   * @param {number} year
   * @param {string} category
   * @returns {Array<{ month: number, records: Array<object> }>}
   */
  function groupRecordsByMonth(items, year, category) {
    var byMonth = new Map();

    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (item.watchedYear !== year) {
        continue;
      }
      if (category !== "all" && item.category !== category) {
        continue;
      }

      if (!byMonth.has(item.watchedMonth)) {
        byMonth.set(item.watchedMonth, []);
      }
      byMonth.get(item.watchedMonth).push(item);
    }

    var months = Array.from(byMonth.keys()).sort(function (a, b) {
      return b - a;
    });

    return months.map(function (month) {
      return {
        month: month,
        records: byMonth.get(month)
      };
    });
  }

  /**
   * 任意項目から空でない補足テキスト配列を組み立てる。
   * @param {object} item
   * @returns {Array<string>}
   */
  function buildMetaParts(item) {
    var parts = [];
    if (item.titleYear !== null) {
      parts.push(String(item.titleYear) + "年");
    }
    if (item.season) {
      parts.push(item.season);
    }
    if (item.episode) {
      parts.push(item.episode);
    }
    if (item.originalTitle) {
      parts.push(item.originalTitle);
    }
    return parts;
  }

  /**
   * 選択種別に対応する件数表示テキストを返す。再鑑賞も1件として数える。
   * @param {string} category
   * @param {number} count
   * @returns {string}
   */
  function formatCountLabel(category, count) {
    var scope = category === "all" ? "全" : CATEGORY_LABELS[category] || "全";
    return scope + String(count) + "件";
  }

  /**
   * @param {Array<{ records: Array<object> }>} groups
   * @returns {number}
   */
  function countGroupedRecords(groups) {
    var total = 0;
    for (var i = 0; i < groups.length; i += 1) {
      total += groups[i].records.length;
    }
    return total;
  }

  function readInitialYearFromQuery(search, availableYears) {
    if (!search || !availableYears.length) {
      return availableYears.length ? availableYears[0] : null;
    }

    var params = new URLSearchParams(search);
    var rawYear = params.get("year");
    if (rawYear && /^\d{4}$/.test(rawYear)) {
      var parsed = Number(rawYear);
      if (availableYears.indexOf(parsed) !== -1) {
        return parsed;
      }
    }

    return availableYears[0];
  }

  function initWatchingPage() {
    if (typeof document === "undefined") {
      return;
    }

    var section = document.querySelector("[data-watching-root]");
    if (!section) {
      return;
    }

    var controlsEl = section.querySelector("[data-watching-controls]");
    var yearSelectEl = section.querySelector("[data-watching-year-select]");
    var filterListEl = section.querySelector("[data-watching-filter-list]");
    var archiveEl = section.querySelector("[data-watching-archive]");
    var messageEl = section.querySelector("[data-watching-message]");
    var countEl = section.querySelector("[data-watching-count]");

    if (!controlsEl || !yearSelectEl || !filterListEl || !archiveEl || !messageEl || !countEl) {
      return;
    }

    var dataUrl = section.getAttribute("data-watching-data-url") || DEFAULT_DATA_URL;
    var state = {
      items: [],
      years: [],
      selectedYear: null,
      selectedCategory: "all"
    };

    function showMessage(text, isError) {
      messageEl.textContent = text;
      messageEl.classList.toggle("is-error", Boolean(isError));
      messageEl.hidden = false;
    }

    function hideMessage() {
      messageEl.textContent = "";
      messageEl.classList.remove("is-error");
      messageEl.hidden = true;
    }

    function syncYearQuery(year) {
      if (typeof window === "undefined" || !window.history || !window.history.replaceState) {
        return;
      }
      try {
        var url = new URL(window.location.href);
        url.searchParams.set("year", String(year));
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch (_err) {
        // ignore
      }
    }

    function renderYearOptions() {
      yearSelectEl.textContent = "";
      for (var i = 0; i < state.years.length; i += 1) {
        var y = state.years[i];
        var option = document.createElement("option");
        option.value = String(y);
        option.textContent = String(y) + "年";
        if (y === state.selectedYear) {
          option.selected = true;
        }
        yearSelectEl.appendChild(option);
      }
    }

    function renderCategoryFilters() {
      filterListEl.textContent = "";
      for (var i = 0; i < FILTER_OPTIONS.length; i += 1) {
        var opt = FILTER_OPTIONS[i];
        var li = document.createElement("li");
        var button = document.createElement("button");
        button.type = "button";
        button.className = "watching-filter-button";
        if (opt.value === state.selectedCategory) {
          button.classList.add("is-active");
        }
        button.setAttribute("aria-pressed", opt.value === state.selectedCategory ? "true" : "false");
        button.setAttribute("data-category", opt.value);
        button.textContent = opt.label;
        li.appendChild(button);
        filterListEl.appendChild(li);
      }
    }

    function renderArchive() {
      archiveEl.textContent = "";

      if (state.selectedYear === null) {
        archiveEl.hidden = true;
        countEl.hidden = true;
        showMessage("まだ鑑賞記録はありません。", false);
        return;
      }

      var groups = groupRecordsByMonth(state.items, state.selectedYear, state.selectedCategory);

      countEl.textContent = formatCountLabel(
        state.selectedCategory,
        countGroupedRecords(groups)
      );
      countEl.hidden = false;

      if (groups.length === 0) {
        archiveEl.hidden = true;
        showMessage("該当する鑑賞記録はありません。", false);
        return;
      }

      hideMessage();
      archiveEl.hidden = false;

      for (var i = 0; i < groups.length; i += 1) {
        var group = groups[i];
        var monthSection = document.createElement("section");
        monthSection.className = "watching-month-group";
        monthSection.setAttribute("aria-label", String(group.month) + "月の鑑賞記録");

        var heading = document.createElement("h2");
        heading.className = "watching-month-heading";
        heading.textContent = String(group.month) + "月";
        monthSection.appendChild(heading);

        var list = document.createElement("ul");
        list.className = "watching-record-list";

        for (var j = 0; j < group.records.length; j += 1) {
          var item = group.records[j];
          var row = document.createElement("li");
          row.className = "watching-record-item";

          var timeEl = document.createElement("time");
          timeEl.className = "watching-record-date";
          timeEl.setAttribute("datetime", item.watchedOn);
          timeEl.textContent = String(item.watchedMonth) + "/" + String(item.watchedDay);
          row.appendChild(timeEl);

          var mainEl = document.createElement("div");
          mainEl.className = "watching-record-main";

          var titleEl = document.createElement("p");
          titleEl.className = "watching-record-title";
          titleEl.textContent = item.title;
          mainEl.appendChild(titleEl);

          var metaEl = document.createElement("p");
          metaEl.className = "watching-record-meta";

          var mobileCat = document.createElement("span");
          mobileCat.className = "watching-record-category watching-record-category--mobile";
          mobileCat.textContent = item.categoryLabel;
          metaEl.appendChild(mobileCat);

          var metaParts = buildMetaParts(item);
          if (metaParts.length > 0) {
            var metaText = document.createElement("span");
            metaText.className = "watching-record-meta-text";
            metaText.textContent = metaParts.join(" / ");
            metaEl.appendChild(metaText);
          } else {
            metaEl.classList.add("watching-record-meta--category-only");
          }

          mainEl.appendChild(metaEl);
          row.appendChild(mainEl);

          var desktopCat = document.createElement("span");
          desktopCat.className = "watching-record-category watching-record-category--desktop";
          desktopCat.textContent = item.categoryLabel;
          row.appendChild(desktopCat);

          list.appendChild(row);
        }

        monthSection.appendChild(list);
        archiveEl.appendChild(monthSection);
      }
    }

    yearSelectEl.addEventListener("change", function () {
      var nextYear = Number(yearSelectEl.value);
      if (state.years.indexOf(nextYear) !== -1) {
        state.selectedYear = nextYear;
        syncYearQuery(nextYear);
        renderArchive();
      }
    });

    filterListEl.addEventListener("click", function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== "function") {
        return;
      }
      var button = target.closest("button[data-category]");
      if (!button) {
        return;
      }
      var nextCategory = button.getAttribute("data-category");
      if (nextCategory && nextCategory !== state.selectedCategory) {
        state.selectedCategory = nextCategory;
        renderCategoryFilters();
        renderArchive();
      }
    });

    fetch(dataUrl, { cache: "no-cache" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      })
      .then(function (payload) {
        var normalized = normalizeViewingDocument(payload);
        if (!normalized.ok) {
          throw new Error("Invalid viewing records document");
        }

        state.items = normalized.items;
        state.years = extractAvailableYears(state.items);

        if (state.years.length === 0) {
          controlsEl.hidden = true;
          countEl.hidden = true;
          archiveEl.hidden = true;
          showMessage("まだ鑑賞記録はありません。", false);
          return;
        }

        state.selectedYear = readInitialYearFromQuery(
          typeof window !== "undefined" ? window.location.search : "",
          state.years
        );

        renderYearOptions();
        renderCategoryFilters();
        controlsEl.hidden = false;
        renderArchive();
      })
      .catch(function () {
        controlsEl.hidden = true;
        countEl.textContent = "";
        countEl.hidden = true;
        archiveEl.hidden = true;
        showMessage("鑑賞記録の読み込みに失敗しました。時間をおいて再度お試しください。", true);
      });
  }

  var api = {
    CATEGORY_LABELS: CATEGORY_LABELS,
    FILTER_OPTIONS: FILTER_OPTIONS,
    parseCalendarDate: parseCalendarDate,
    normalizeViewingDocument: normalizeViewingDocument,
    extractAvailableYears: extractAvailableYears,
    groupRecordsByMonth: groupRecordsByMonth,
    buildMetaParts: buildMetaParts,
    formatCountLabel: formatCountLabel,
    countGroupedRecords: countGroupedRecords,
    readInitialYearFromQuery: readInitialYearFromQuery
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.WatchingRecords = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initWatchingPage);
    } else {
      initWatchingPage();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
