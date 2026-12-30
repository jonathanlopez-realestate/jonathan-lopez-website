/* Shared simplified navigation. Markup is embedded in each page so links work without JavaScript. */
(function () {
  "use strict";
  var desk = document.querySelector(".jlsm-desk");
  var mobile = document.getElementById("jlsm-menu");
  var burger = document.querySelector(".jlsm-burger");
  if (!desk || !mobile || !burger) return;
  var close = mobile.querySelector(".jlsm-close");
  var mq = window.matchMedia("(min-width:1024px)");
  var inerted = [];
  var hoverTimer;

  function setGroup(button, open) {
    var panel = document.getElementById(button.getAttribute("aria-controls"));
    button.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
  }
  function closeGroups(root, except) {
    root.querySelectorAll("[data-jlsm-toggle]").forEach(function (b) {
      if (b !== except) setGroup(b, false);
    });
  }
  function syncMobile() {
    var opened = Array.from(mobile.querySelectorAll('[data-jlsm-toggle][aria-expanded="true"]'));
    mobile.classList.toggle("has-open", opened.length > 0);
    mobile.classList.toggle("nb-open", opened.some(function (b) { return b.dataset.jlsmToggle === "neighborhoods"; }));
  }
  function position(button) {
    var panel = document.getElementById(button.getAttribute("aria-controls"));
    var header = desk.closest("header");
    var hr = header.getBoundingClientRect();
    var br = button.getBoundingClientRect();
    var width = Math.min(panel.classList.contains("jlsm-nbpanel") ? 760 : 300, window.innerWidth - 32);
    var left = br.left - 12;
    if (panel.classList.contains("jlsm-nbpanel")) {
      left = Math.max(16, Math.min(br.left + br.width / 2 - width / 2, window.innerWidth - width - 16));
    }
    left = Math.max(16, Math.min(left, window.innerWidth - width - 16));
    var top = hr.bottom + 8;
    // Fixed descendants use a transformed or filtered ancestor as their coordinate system.
    var originX = 0, originY = 0;
    for (var el = panel.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (cs.transform !== "none" || cs.filter !== "none" || (cs.backdropFilter && cs.backdropFilter !== "none") ||
          cs.perspective !== "none" || /paint|layout|strict|content/.test(cs.contain)) {
        var r = el.getBoundingClientRect();
        originX = r.left + el.clientLeft;
        originY = r.top + el.clientTop;
        break;
      }
    }
    panel.style.setProperty("--jlsm-top", (top - originY) + "px");
    panel.style.setProperty("--jlsm-left", (left - originX) + "px");
    panel.style.maxHeight = Math.max(200, window.innerHeight - top - 16) + "px";
    panel.style.overflowY = "auto";
  }
  function openDesk(button) {
    clearTimeout(hoverTimer);
    closeGroups(desk, button);
    setGroup(button, true);
    position(button);
  }
  desk.querySelectorAll("[data-jlsm-toggle]").forEach(function (button) {
    var group = button.parentElement;
    button.addEventListener("click", function () {
      if (button.getAttribute("aria-expanded") === "true" && group.dataset.hoverOpened !== "true") {
        setGroup(button, false);
      } else {
        openDesk(button);
        group.dataset.hoverOpened = "false";
      }
    });
    button.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        openDesk(button);
        group.dataset.hoverOpened = "false";
        var first = group.querySelector(".jlsm-panel a");
        if (first) first.focus();
      }
    });
    group.addEventListener("mouseenter", function () {
      if (mq.matches && window.matchMedia("(hover:hover) and (pointer:fine)").matches) {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () {
          if (button.getAttribute("aria-expanded") !== "true") {
            openDesk(button);
            group.dataset.hoverOpened = "true";
          }
        }, 100);
      }
    });
    group.addEventListener("mouseleave", function () {
      clearTimeout(hoverTimer);
      if (group.dataset.hoverOpened === "true") {
        hoverTimer = setTimeout(function () {
          if (!group.contains(document.activeElement) || document.activeElement === button) {
            setGroup(button, false);
            group.dataset.hoverOpened = "false";
          }
        }, 220);
      }
    });
    group.addEventListener("focusout", function (e) {
      if (e.relatedTarget && !group.contains(e.relatedTarget)) {
        setGroup(button, false);
        group.dataset.hoverOpened = "false";
      }
    });
  });

  mobile.querySelectorAll("[data-jlsm-toggle]").forEach(function (button) {
    button.addEventListener("click", function () {
      var open = button.getAttribute("aria-expanded") !== "true";
      closeGroups(mobile, button);
      setGroup(button, open);
      syncMobile();
      mobile.querySelector(".jlsm-scroll").scrollTop = 0;
    });
  });

  function setMobile(open, restoreFocus) {
    mobile.hidden = !open;
    mobile.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("jlsm-lock", open);
    document.body.classList.toggle("menu-open", open);
    if (open) {
      closeGroups(desk);
      Array.from(document.body.children).forEach(function (el) {
        if (el !== mobile && !el.contains(mobile) && el.tagName !== "SCRIPT" && !el.inert) {
          el.inert = true;
          inerted.push(el);
        }
      });
      close.focus();
    } else {
      inerted.forEach(function (el) { el.inert = false; });
      inerted = [];
      closeGroups(mobile);
      syncMobile();
      if (restoreFocus !== false) burger.focus();
    }
  }
  burger.addEventListener("click", function () { setMobile(true); });
  close.addEventListener("click", function () { setMobile(false); });
  mobile.addEventListener("click", function (e) {
    var a = e.target.closest("a");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href.indexOf("#valuation") !== -1 && (location.pathname === "/" || location.pathname === "/index.html")) {
      e.preventDefault();
      setMobile(false, false);
      var target = document.getElementById("valuation");
      if (target) {
        history.pushState(null, "", "#valuation");
        target.scrollIntoView();
      }
    } else if (href.indexOf("tel:") !== 0) {
      setMobile(false, false);
    }
  });
  document.addEventListener("click", function (e) {
    if (!desk.contains(e.target)) closeGroups(desk);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!mobile.hidden) {
        setMobile(false);
      } else {
        var b = desk.querySelector('[data-jlsm-toggle][aria-expanded="true"]');
        if (b) {
          closeGroups(desk);
          b.focus();
        }
      }
    }
    if (e.key === "Tab" && !mobile.hidden) {
      var items = Array.from(mobile.querySelectorAll('a[href],button:not([disabled])')).filter(function (el) {
        return el.getClientRects().length > 0;
      });
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  function reposition() {
    var b = desk.querySelector('[data-jlsm-toggle][aria-expanded="true"]');
    if (b) position(b);
  }
  window.addEventListener("resize", reposition);
  window.addEventListener("scroll", reposition, {passive:true});
  mq.addEventListener("change", function () {
    closeGroups(desk);
    if (!mobile.hidden) setMobile(false, false);
  });
  var path = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  document.querySelectorAll(".jlsm a[href^='/']").forEach(function (a) {
    var h = a.getAttribute("href");
    if (h.indexOf("#") !== -1 || h === "/") return;
    if ((h.replace(/\/$/, "") || "/") === path) a.setAttribute("aria-current", "page");
  });
})();
