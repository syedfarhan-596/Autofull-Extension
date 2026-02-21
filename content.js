let mappingMode = false;
let autoMappingMode = false;
let lastClickedElement = null;
let currentColumn = null;

// Listen for clicks when in mapping mode
document.addEventListener(
  "click",
  (e) => {
    if (!mappingMode && !autoMappingMode) return;

    e.preventDefault();
    e.stopPropagation();

    // Remove previous outline
    if (lastClickedElement) {
      lastClickedElement.style.outline = "";
    }

    // For React/Mantine, find the actual input element
    lastClickedElement = findInputElement(e.target);
    
    if (lastClickedElement) {
      lastClickedElement.style.outline = "3px solid #4CAF50";
      if (mappingMode) {
        saveMapping();
      } else if (autoMappingMode) {
        saveAutoMapping();
      }
    } else {
      showNotification("Please click directly on an input field");
    }

    mappingMode = false;
    autoMappingMode = false;
    document.body.style.cursor = "default";
  },
  true
);

// Find the actual input element (React/Mantine often wraps inputs in divs)
function findInputElement(element) {
  // Check if clicked element is already an input
  if (isFormElement(element)) {
    return element;
  }

  // Search children for input elements
  const input = element.querySelector('input, textarea, select, [contenteditable="true"]');
  if (input) {
    return input;
  }

  // Search parent and siblings (Mantine often has input as sibling)
  let current = element;
  for (let i = 0; i < 5; i++) {
    if (current.parentElement) {
      const foundInput = current.parentElement.querySelector('input, textarea, select');
      if (foundInput) {
        return foundInput;
      }
      current = current.parentElement;
    }
  }

  return null;
}

function isFormElement(el) {
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  try {
    if (msg.type === "PING") {
      sendResponse({ success: true });
      return true;
    }

    if (msg.type === "AUTO_FILL") {
      autoFillCombined(msg.rowData).then(count => {
        sendResponse({ success: true, count });
      });
      return true;
    }

    if (msg.type === "START_AUTO_MAPPING") {
      autoMappingMode = true;
      currentColumn = msg.column;

      // Visual feedback
      document.body.style.cursor = "crosshair";

      // Show notification
      showNotification("Click on the field for: " + msg.column);

      sendResponse({ success: true });
      return true;
    }

    if (msg.type === "START_MAPPING") {
      mappingMode = true;
      currentColumn = msg.column;

      // Visual feedback
      document.body.style.cursor = "crosshair";

      // Show notification
      showNotification("Click on the field you want to map to: " + msg.column);

      sendResponse({ success: true });
    }

    if (msg.type === "FILL_FORM") {
      autofill(msg.rowData).then(count => {
        sendResponse({ success: true, count });
      });
      return true;
    }
  } catch (error) {
    console.error("Content script error:", error);
    sendResponse({ success: false, error: error.message });
  }

  return true;
});

// Save the auto mapping (for additional fields in auto-fill mode)
function saveAutoMapping() {
  if (!lastClickedElement || !currentColumn) {
    alert("No field selected");
    return;
  }

  const selector = generateSelector(lastClickedElement);
  const type = detectType(lastClickedElement);

  chrome.storage.local.get(["autoMappings"], (data) => {
    const mappings = data.autoMappings || [];

    const existingIndex = mappings.findIndex(
      (m) => m.domain === location.hostname && m.selector === selector
    );

    const newMapping = {
      domain: location.hostname,
      selector,
      column: currentColumn,
      type,
    };

    if (existingIndex >= 0) {
      mappings[existingIndex] = newMapping;
    } else {
      mappings.push(newMapping);
    }

    chrome.storage.local.set({ autoMappings: mappings }, () => {
      showNotification(`Additional mapping saved: ${currentColumn} → ${selector}`);
      lastClickedElement.style.outline = "";
      lastClickedElement = null;
      currentColumn = null;
      document.body.style.cursor = "default";
    });
  });
}

// Save the mapping (for manual mapping mode)
function saveMapping() {
  if (!lastClickedElement || !currentColumn) {
    alert("No field selected");
    return;
  }

  const selector = generateSelector(lastClickedElement);
  const type = detectType(lastClickedElement);

  chrome.storage.local.get(["mappings"], (data) => {
    const mappings = data.mappings || [];

    const existingIndex = mappings.findIndex(
      (m) => m.domain === location.hostname && m.selector === selector
    );

    const newMapping = {
      domain: location.hostname,
      selector,
      column: currentColumn,
      type,
    };

    if (existingIndex >= 0) {
      mappings[existingIndex] = newMapping;
    } else {
      mappings.push(newMapping);
    }

    chrome.storage.local.set({ mappings }, () => {
      showNotification(`Mapping saved: ${currentColumn} → ${selector}`);
      lastClickedElement.style.outline = "";
      lastClickedElement = null;
      currentColumn = null;
      document.body.style.cursor = "default";
    });
  });
}

// Generate a reliable CSS selector for an element
function generateSelector(el) {
  // Priority: ID > Name > Placeholder > Data attributes > Aria-label > Class > Tag with index
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
  }

  if (el.name) {
    return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.name)}"]`;
  }

  // Check placeholder (common in React forms)
  if (el.placeholder) {
    return `${el.tagName.toLowerCase()}[placeholder="${CSS.escape(el.placeholder)}"]`;
  }

  // Check for data attributes
  for (let attr of el.attributes) {
    if (attr.name.startsWith("data-") && attr.value) {
      return `${el.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]`;
    }
  }

  // Check aria-label (common in Mantine)
  if (el.getAttribute("aria-label")) {
    return `${el.tagName.toLowerCase()}[aria-label="${CSS.escape(el.getAttribute("aria-label"))}"]`;
  }

  // Use class if available
  if (el.className && typeof el.className === "string") {
    const classes = el.className.trim().split(/\s+/).filter(Boolean);
    if (classes.length > 0 && classes.length < 5) {
      const classSelector = classes.map((c) => CSS.escape(c)).join(".");
      return `${el.tagName.toLowerCase()}.${classSelector}`;
    }
  }

  // Fallback: use nth-of-type
  const parent = el.parentElement;
  if (parent) {
    const siblings = Array.from(parent.children).filter(
      (child) => child.tagName === el.tagName
    );
    const index = siblings.indexOf(el) + 1;
    return `${parent.tagName.toLowerCase()} > ${el.tagName.toLowerCase()}:nth-of-type(${index})`;
  }

  return el.tagName.toLowerCase();
}

// Detect input type
function detectType(el) {
  if (el.isContentEditable) return "rich-text";
  if (el.tagName === "SELECT") return "select";
  if (el.tagName === "TEXTAREA") return "textarea";
  if (el.type === "date") return "date";
  if (el.type === "checkbox") return "checkbox";
  if (el.type === "radio") return "radio";
  if (el.type === "number") return "number";
  return "input";
}

// Auto-fill combining name-based + additional manual mappings
async function autoFillCombined(rowData) {
  let autoFilledCount = 0;
  let manualFilledCount = 0;

  // First, auto-fill by name attributes
  Object.entries(rowData).forEach(([columnName, value]) => {
    if (value === undefined || value === null) return;

    // Try to find input by name attribute
    const selector = `input[name="${columnName}"], textarea[name="${columnName}"], select[name="${columnName}"]`;
    const elements = document.querySelectorAll(selector);

    elements.forEach((el) => {
      try {
        const type = detectType(el);
        if (fillElement(el, value, type)) {
          autoFilledCount++;
        }
      } catch (error) {
        console.error(`Error filling element ${columnName}:`, error);
      }
    });
  });

  // Then, fill additional manually mapped fields
  manualFilledCount = await new Promise((resolve) => {
    chrome.storage.local.get(["autoMappings"], (data) => {
      const mappings = data.autoMappings || [];
      const domainMappings = mappings.filter((m) => m.domain === location.hostname);

      let count = 0;

      domainMappings.forEach((m) => {
        try {
          const el = document.querySelector(m.selector);
          if (!el) {
            console.warn(`Element not found for selector: ${m.selector}`);
            return;
          }

          const value = rowData[m.column];
          if (value === undefined || value === null) {
            console.warn(`No value for column: ${m.column}`);
            return;
          }

          if (fillElement(el, value, m.type)) {
            count++;
          }
        } catch (error) {
          console.error(`Error filling additional field ${m.selector}:`, error);
        }
      });

      resolve(count);
    });
  });

  const totalCount = autoFilledCount + manualFilledCount;

  if (totalCount > 0) {
    showNotification(
      `Auto-filled ${autoFilledCount} field(s)` +
      (manualFilledCount > 0 ? ` + ${manualFilledCount} additional field(s)` : '')
    );
  } else {
    showNotification("No matching fields found. Try adding manual mappings.");
  }

  return totalCount;
}

// Autofill form using stored mappings (Manual Mapping mode)
async function autofill(rowData) {
  return new Promise((resolve) => {
    chrome.storage.local.get(["mappings"], (data) => {
      const mappings = data.mappings || [];
      const domainMappings = mappings.filter((m) => m.domain === location.hostname);

      if (domainMappings.length === 0) {
        showNotification("No mappings found. Use the Manual Mapping tab to create mappings.");
        resolve(0);
        return;
      }

      let filledCount = 0;

      domainMappings.forEach((m) => {
        try {
          const el = document.querySelector(m.selector);
          if (!el) {
            console.warn(`Element not found for selector: ${m.selector}`);
            return;
          }

          const value = rowData[m.column];
          if (value === undefined || value === null) {
            console.warn(`No value for column: ${m.column}`);
            return;
          }

          if (fillElement(el, value, m.type)) {
            filledCount++;
          }
        } catch (error) {
          console.error(`Error filling element with selector ${m.selector}:`, error);
        }
      });

      showNotification(`Filled ${filledCount} field(s)`);
      resolve(filledCount);
    });
  });
}

// Fill a single element with a value (React-compatible)
function fillElement(el, value, type) {
  try {
    // Get React's internal instance
    const reactPropsKey = Object.keys(el).find(key => 
      key.startsWith('__reactProps') || key.startsWith('__reactInternalInstance')
    );

    switch (type) {
      case "rich-text":
        setReactValue(el, String(value));
        el.innerHTML = String(value);
        break;

      case "select":
        const options = Array.from(el.options);
        const matchingOption = options.find(
          (opt) =>
            opt.value === String(value) ||
            opt.text.toLowerCase() === String(value).toLowerCase()
        );
        if (matchingOption) {
          setReactValue(el, matchingOption.value);
        }
        break;

      case "checkbox":
        const shouldCheck =
          value === true ||
          value === "true" ||
          value === "yes" ||
          value === "1" ||
          value === 1;
        setReactChecked(el, shouldCheck);
        break;

      case "radio":
        if (el.value === String(value)) {
          setReactChecked(el, true);
        }
        break;

      case "date":
        let dateValue = value;
        if (value instanceof Date) {
          dateValue = value.toISOString().split("T")[0];
        } else if (typeof value === "string") {
          const date = new Date(value);
          if (!isNaN(date.getTime())) {
            dateValue = date.toISOString().split("T")[0];
          }
        }
        setReactValue(el, dateValue);
        break;

      case "number":
        setReactValue(el, Number(value));
        break;

      default:
        setReactValue(el, String(value));
    }

    return true;
  } catch (error) {
    console.error("Error filling element:", error);
    return false;
  }
}

// Set value for React inputs (triggers React's state update)
function setReactValue(element, value) {
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  )?.set;

  const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value"
  )?.set;

  const nativeSelectValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    "value"
  )?.set;

  if (element.tagName === "INPUT" && nativeInputValueSetter) {
    nativeInputValueSetter.call(element, value);
  } else if (element.tagName === "TEXTAREA" && nativeTextAreaValueSetter) {
    nativeTextAreaValueSetter.call(element, value);
  } else if (element.tagName === "SELECT" && nativeSelectValueSetter) {
    nativeSelectValueSetter.call(element, value);
  } else {
    element.value = value;
  }

  // Trigger React events
  const events = ['input', 'change', 'blur'];
  events.forEach(eventType => {
    const event = new Event(eventType, { bubbles: true, cancelable: true });
    element.dispatchEvent(event);
  });

  // Additional React-specific event
  const reactEvent = new InputEvent('input', {
    bubbles: true,
    cancelable: true,
    composed: true
  });
  element.dispatchEvent(reactEvent);

  // Force focus and blur to trigger validation
  element.focus();
  setTimeout(() => element.blur(), 10);
}

// Set checked state for React checkboxes/radios
function setReactChecked(element, checked) {
  const nativeInputCheckSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "checked"
  )?.set;

  if (nativeInputCheckSetter) {
    nativeInputCheckSetter.call(element, checked);
  } else {
    element.checked = checked;
  }

  // Trigger React events
  const event = new Event('change', { bubbles: true, cancelable: true });
  element.dispatchEvent(event);

  const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
  element.dispatchEvent(clickEvent);
}

// Show temporary notification
function showNotification(message) {
  const existing = document.getElementById("autofill-notification");
  if (existing) {
    existing.remove();
  }

  const notification = document.createElement("div");
  notification.id = "autofill-notification";
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: #4CAF50;
    color: white;
    padding: 15px 20px;
    border-radius: 5px;
    box-shadow: 0 2px 10px rgba(0,0,0,0.2);
    z-index: 999999;
    font-family: Arial, sans-serif;
    font-size: 14px;
    max-width: 300px;
    animation: slideIn 0.3s ease-out;
  `;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.style.animation = "slideOut 0.3s ease-out";
    setTimeout(() => notification.remove(), 300);
  }, 3000);
}

// Add CSS animations
const style = document.createElement("style");
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(400px);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(400px);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);