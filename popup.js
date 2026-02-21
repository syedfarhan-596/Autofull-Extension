document.addEventListener("DOMContentLoaded", () => {
  // Tab switching
  const tabButtons = document.querySelectorAll(".tab-button");
  const tabContents = document.querySelectorAll(".tab-content");

  tabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const tabName = button.dataset.tab;

      tabButtons.forEach((btn) => btn.classList.remove("active"));
      tabContents.forEach((content) => content.classList.remove("active"));

      button.classList.add("active");
      document.getElementById(tabName + "Tab").classList.add("active");
    });
  });

  // AUTO FILL TAB
  const fileInputAuto = document.getElementById("fileInputAuto");
  const rowInputAuto = document.getElementById("rowNumberAuto");
  const fillBtnAuto = document.getElementById("fillBtnAuto");
  const autoColumnSelect = document.getElementById("autoColumnSelect");
  const autoMapBtn = document.getElementById("autoMapBtn");
  const autoClearMappingsBtn = document.getElementById("autoClearMappingsBtn");
  const autoMappingList = document.getElementById("autoMappingList");

  let parsedDataAuto = [];
  let columnsAuto = [];

  // Load existing additional mappings for auto fill
  loadAutoMappings();

  fileInputAuto.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];

        parsedDataAuto = XLSX.utils.sheet_to_json(sheet);

        if (parsedDataAuto.length === 0) {
          showStatus("File is empty", "error");
          return;
        }

        columnsAuto = Object.keys(parsedDataAuto[0]);
        populateAutoColumnSelect();

        fillBtnAuto.disabled = false;
        autoMapBtn.disabled = false;
        autoClearMappingsBtn.disabled = false;

        showStatus(`Loaded ${parsedDataAuto.length} rows`, "success");
      } catch (error) {
        showStatus(`Error reading file: ${error.message}`, "error");
      }
    };

    reader.onerror = () => {
      showStatus("Failed to read file", "error");
    };

    reader.readAsArrayBuffer(file);
  });

  function populateAutoColumnSelect() {
    autoColumnSelect.innerHTML = '<option value="">-- Select Column --</option>';
    columnsAuto.forEach((col) => {
      const option = document.createElement("option");
      option.value = col;
      option.textContent = col;
      autoColumnSelect.appendChild(option);
    });
  }

  autoMapBtn.addEventListener("click", async () => {
    const column = autoColumnSelect.value;
    if (!column) {
      showStatus("Please select a column first", "error");
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
        showStatus("Cannot access Chrome internal pages", "error");
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        {
          type: "START_AUTO_MAPPING",
          column: column,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            showStatus("Please refresh the page and try again", "error");
          } else {
            showStatus("Click on the field in the webpage", "info");
            setTimeout(() => window.close(), 500);
          }
        }
      );
    } catch (error) {
      showStatus("Error: " + error.message, "error");
    }
  });

  autoClearMappingsBtn.addEventListener("click", async () => {
    if (confirm("Clear additional mappings for this site?")) {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });

        const domain = new URL(tab.url).hostname;

        chrome.storage.local.get(["autoMappings"], (data) => {
          const mappings = data.autoMappings || [];
          const filtered = mappings.filter((m) => m.domain !== domain);

          chrome.storage.local.set({ autoMappings: filtered }, () => {
            showStatus("Additional mappings cleared", "success");
            loadAutoMappings();
          });
        });
      } catch (error) {
        showStatus("Error clearing mappings", "error");
      }
    }
  });

  function loadAutoMappings() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return;

      const domain = new URL(tabs[0].url).hostname;

      chrome.storage.local.get(["autoMappings"], (data) => {
        const mappings = data.autoMappings || [];
        const domainMappings = mappings.filter((m) => m.domain === domain);

        if (domainMappings.length > 0) {
          autoMappingList.innerHTML = "<strong>Additional mappings:</strong><br>";
          domainMappings.forEach((m) => {
            const div = document.createElement("div");
            div.className = "mapping-item";
            div.textContent = `${m.column} → ${m.selector}`;
            autoMappingList.appendChild(div);
          });
        } else {
          autoMappingList.innerHTML = "<em>No additional mappings</em>";
        }
      });
    });
  }

  fillBtnAuto.addEventListener("click", async () => {
    const rowIndex = Number(rowInputAuto.value) - 1;

    if (!parsedDataAuto.length) {
      showStatus("Upload a file first", "error");
      return;
    }

    if (rowIndex < 0 || rowIndex >= parsedDataAuto.length) {
      showStatus("Invalid row number", "error");
      return;
    }

    const rowData = parsedDataAuto[rowIndex];

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
        showStatus("Cannot access Chrome internal pages", "error");
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        {
          type: "AUTO_FILL",
          rowData,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            showStatus("Please refresh the page and try again", "error");
          } else if (response && response.count !== undefined) {
            showStatus(`Auto-filled ${response.count} field(s) ✔`, "success");
          } else {
            showStatus("Form filled successfully ✔", "success");
          }
        }
      );
    } catch (error) {
      showStatus("Error: " + error.message, "error");
    }
  });

  // MANUAL MAPPING TAB
  const fileInputManual = document.getElementById("fileInputManual");
  const rowInputManual = document.getElementById("rowNumberManual");
  const fillBtnManual = document.getElementById("fillBtnManual");
  const mapBtn = document.getElementById("mapBtn");
  const columnSelect = document.getElementById("columnSelect");
  const clearMappingsBtn = document.getElementById("clearMappingsBtn");
  const status = document.getElementById("status");
  const mappingList = document.getElementById("mappingList");

  let parsedDataManual = [];
  let columns = [];

  loadMappings();

  fileInputManual.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];

        parsedDataManual = XLSX.utils.sheet_to_json(sheet);

        if (parsedDataManual.length === 0) {
          showStatus("File is empty", "error");
          return;
        }

        columns = Object.keys(parsedDataManual[0]);
        populateColumnSelect();

        fillBtnManual.disabled = false;
        mapBtn.disabled = false;

        showStatus(`Loaded ${parsedDataManual.length} rows with ${columns.length} columns`, "success");
      } catch (error) {
        showStatus(`Error reading file: ${error.message}`, "error");
      }
    };

    reader.onerror = () => {
      showStatus("Failed to read file", "error");
    };

    reader.readAsArrayBuffer(file);
  });

  function populateColumnSelect() {
    columnSelect.innerHTML = '<option value="">-- Select Column --</option>';
    columns.forEach((col) => {
      const option = document.createElement("option");
      option.value = col;
      option.textContent = col;
      columnSelect.appendChild(option);
    });
  }

  mapBtn.addEventListener("click", async () => {
    const column = columnSelect.value;
    if (!column) {
      showStatus("Please select a column first", "error");
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
        showStatus("Cannot access Chrome internal pages", "error");
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        {
          type: "START_MAPPING",
          column: column,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            showStatus("Please refresh the page and try again", "error");
          } else {
            showStatus("Click on a field in the webpage to map it", "info");
            setTimeout(() => window.close(), 500);
          }
        }
      );
    } catch (error) {
      showStatus("Error: " + error.message, "error");
    }
  });

  fillBtnManual.addEventListener("click", async () => {
    const rowIndex = Number(rowInputManual.value) - 1;

    if (!parsedDataManual.length) {
      showStatus("Upload a file first", "error");
      return;
    }

    if (rowIndex < 0 || rowIndex >= parsedDataManual.length) {
      showStatus("Invalid row number", "error");
      return;
    }

    const rowData = parsedDataManual[rowIndex];

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
        showStatus("Cannot access Chrome internal pages", "error");
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        {
          type: "FILL_FORM",
          rowData,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            showStatus("Please refresh the page and try again", "error");
          } else if (response && response.count !== undefined) {
            showStatus(`Filled ${response.count} field(s) ✔`, "success");
          } else {
            showStatus("Form filled successfully ✔", "success");
          }
        }
      );
    } catch (error) {
      showStatus("Error: " + error.message, "error");
    }
  });

  clearMappingsBtn.addEventListener("click", async () => {
    if (confirm("Are you sure you want to clear all mappings?")) {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });

        const domain = new URL(tab.url).hostname;

        chrome.storage.local.get(["mappings"], (data) => {
          const mappings = data.mappings || [];
          const filtered = mappings.filter((m) => m.domain !== domain);

          chrome.storage.local.set({ mappings: filtered }, () => {
            showStatus("Mappings cleared", "success");
            loadMappings();
          });
        });
      } catch (error) {
        showStatus("Error clearing mappings", "error");
      }
    }
  });

  function loadMappings() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return;

      const domain = new URL(tabs[0].url).hostname;

      chrome.storage.local.get(["mappings"], (data) => {
        const mappings = data.mappings || [];
        const domainMappings = mappings.filter((m) => m.domain === domain);

        if (domainMappings.length > 0) {
          mappingList.innerHTML = "<strong>Current mappings:</strong><br>";
          domainMappings.forEach((m) => {
            const div = document.createElement("div");
            div.className = "mapping-item";
            div.textContent = `${m.column} → ${m.selector}`;
            mappingList.appendChild(div);
          });
        } else {
          mappingList.innerHTML = "<em>No mappings yet</em>";
        }
      });
    });
  }

  function showStatus(message, type) {
    status.textContent = message;
    status.className = type;
  }
});