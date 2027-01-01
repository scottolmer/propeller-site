(function () {
  if (window.ppSignupAttribution) return;

  var storageKey = "pp_signup_attribution_v1";
  var ttlMs = 90 * 24 * 60 * 60 * 1000;
  var fields = [
    "source", "medium", "campaign", "term", "content", "page",
    "referrer", "click_id", "click_id_type", "captured_at"
  ];
  // Shared with app.propellerpicks.com; keep in step with the app's
  // web/lib/signup-attribution.ts.
  var cookieName = "pp_attribution";
  var cookieMaxChars = 3500;
  var ownHosts = ["propellerpicks.com", "www.propellerpicks.com", "app.propellerpicks.com"];
  // Sign-in and payment pages sit in the middle of a visit and never start one.
  var passThroughHosts = ownHosts.concat([
    "accounts.google.com", "appleid.apple.com", "checkout.stripe.com", "billing.stripe.com"
  ]);
  var initialized = false;

  function paramValue(params, key) {
    var raw = params.get(key);
    return raw ? raw.trim().slice(0, 500) : "";
  }

  function urlWithoutQuery(rawUrl) {
    if (!rawUrl) return "";
    try {
      var url = new URL(rawUrl);
      return url.origin + url.pathname;
    } catch (error) {
      return "";
    }
  }

  function capturedMs(touch) {
    return Date.parse(touch.captured_at || "");
  }

  function liveAttribution(stored) {
    if (!stored || !stored.first_touch || !stored.last_touch) return null;
    var age = Date.now() - capturedMs(stored.last_touch);
    return Number.isFinite(age) && age <= ttlMs ? stored : null;
  }

  function readLocalAttribution() {
    try {
      var stored = liveAttribution(JSON.parse(window.localStorage.getItem(storageKey) || "null"));
      if (!stored) window.localStorage.removeItem(storageKey);
      return stored;
    } catch (error) {
      return null;
    }
  }

  function readSharedAttribution() {
    try {
      var raw = (document.cookie || "").split(";").map(function (part) {
        return part.trim();
      }).find(function (part) { return part.indexOf(cookieName + "=") === 0; });
      return raw ? liveAttribution(JSON.parse(decodeURIComponent(raw.slice(cookieName.length + 1)))) : null;
    } catch (error) {
      return null;
    }
  }

  function isSelfReferral(touch) {
    return ownHosts.includes(String(touch.source || "").toLowerCase());
  }

  // Earliest first touch, and latest last touch that names a real source, from
  // what this domain and the app each remember.
  function readStoredAttribution() {
    var records = [readLocalAttribution(), readSharedAttribution()].filter(Boolean);
    function real(touch) { return !isSelfReferral(touch) && Number.isFinite(capturedMs(touch)); }
    var firsts = records.map(function (item) { return item.first_touch; }).filter(real)
      .sort(function (a, b) { return capturedMs(a) - capturedMs(b); });
    var lasts = records.map(function (item) { return item.last_touch; }).filter(real)
      .sort(function (a, b) {
        return Number(a.source === "(direct)") - Number(b.source === "(direct)") || capturedMs(b) - capturedMs(a);
      });
    var first = firsts[0] || lasts[0];
    var last = lasts[0] || firsts[0];
    return first && last ? { first_touch: first, last_touch: last } : null;
  }

  function writeSharedAttribution(attribution) {
    try {
      var hostname = window.location.hostname || "";
      if (hostname !== "propellerpicks.com" && !/\.propellerpicks\.com$/.test(hostname)) return;
      var remaining = capturedMs(attribution.last_touch) + ttlMs - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) return;
      // Labels and paths only: ad click ids and referrers stay out of the cookie.
      var encode = function (names) {
        var copy = function (touch) {
          var output = {};
          names.forEach(function (name) {
            if (touch[name]) output[name] = String(touch[name]).slice(0, name === "page" ? 200 : 100);
          });
          return output;
        };
        return encodeURIComponent(JSON.stringify({
          first_touch: copy(attribution.first_touch), last_touch: copy(attribution.last_touch)
        }));
      };
      var encoded = encode(["source", "medium", "campaign", "term", "content", "page", "captured_at"]);
      if (encoded.length > cookieMaxChars) encoded = encode(["source", "medium", "campaign", "page", "captured_at"]);
      if (encoded.length > cookieMaxChars) return;
      document.cookie = cookieName + "=" + encoded + "; Domain=.propellerpicks.com; Path=/; Max-Age=" +
        Math.floor(remaining / 1000) + "; SameSite=Lax; Secure";
    } catch (error) {
      // Signup links still carry attribution when cookies are blocked.
    }
  }

  function sourceMedium(params, referrer) {
    var utmSource = paramValue(params, "utm_source");
    var utmMedium = paramValue(params, "utm_medium");
    if (utmSource || utmMedium) {
      return { source: utmSource || "(not set)", medium: utmMedium || "(not set)" };
    }
    if (paramValue(params, "gclid") || paramValue(params, "gbraid") || paramValue(params, "wbraid")) {
      return { source: "google", medium: "cpc" };
    }
    if (paramValue(params, "msclkid")) return { source: "microsoft", medium: "cpc" };
    if (paramValue(params, "fbclid")) return { source: "meta", medium: "paid_social" };

    if (referrer) {
      try {
        var hostname = new URL(referrer).hostname.toLowerCase();
        if (passThroughHosts.includes(hostname)) return { source: "(direct)", medium: "(none)" };
        if (/(^|\.)google\./.test(hostname)) return { source: "google", medium: "organic" };
        if (/(^|\.)bing\.com$/.test(hostname)) return { source: "bing", medium: "organic" };
        if (/(^|\.)search\.yahoo\.com$/.test(hostname)) return { source: "yahoo", medium: "organic" };
        if (/(^|\.)duckduckgo\.com$/.test(hostname)) return { source: "duckduckgo", medium: "organic" };
        if (/(^|\.)(t\.co|twitter\.com|x\.com)$/.test(hostname)) return { source: "twitter", medium: "social" };
        if (/(^|\.)(facebook\.com|instagram\.com)$/.test(hostname)) return { source: "meta", medium: "social" };
        if (/(^|\.)linkedin\.com$/.test(hostname)) return { source: "linkedin", medium: "social" };
        if (/(^|\.)reddit\.com$/.test(hostname)) return { source: "reddit", medium: "social" };
        if (/(^|\.)(youtube\.com|youtu\.be)$/.test(hostname)) return { source: "youtube", medium: "social" };
        if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(hostname)) return { source: "chatgpt", medium: "ai_referral" };
        if (/(^|\.)perplexity\.ai$/.test(hostname)) return { source: "perplexity", medium: "ai_referral" };
        if (/(^|\.)(claude\.ai|anthropic\.com)$/.test(hostname)) return { source: "claude", medium: "ai_referral" };
        if (/(^|\.)gemini\.google\.com$/.test(hostname)) return { source: "gemini", medium: "ai_referral" };
        if (/(^|\.)copilot\.microsoft\.com$/.test(hostname)) return { source: "copilot", medium: "ai_referral" };
        return { source: hostname, medium: "referral" };
      } catch (error) {
        // Fall through to direct when the browser supplies a malformed referrer.
      }
    }
    return { source: "(direct)", medium: "(none)" };
  }

  function hasExplicitAcquisition(params) {
    return [
      "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
      "gclid", "gbraid", "wbraid", "msclkid", "fbclid"
    ].some(function (key) { return Boolean(paramValue(params, key)); });
  }

  function hasAdvertisingClickId(params) {
    return ["gclid", "gbraid", "wbraid", "msclkid", "fbclid"].some(function (key) {
      return Boolean(paramValue(params, key));
    });
  }

  function referrerType(referrer) {
    if (!referrer) return "direct";
    try {
      var hostname = new URL(referrer).hostname.toLowerCase();
      if (passThroughHosts.includes(hostname)) {
        return "first_party";
      }
      return "external";
    } catch (error) {
      return "direct";
    }
  }

  function currentTouch(stored) {
    var params = new URLSearchParams(window.location.search);
    var referrer = document.referrer || "";
    var attribution = sourceMedium(params, referrer);
    var explicitAcquisition = hasExplicitAcquisition(params);
    var referrerState = referrerType(referrer);
    var sameSiteNavigation = referrerState === "first_party";
    // Internal navigation and direct returns are continuations of the stored
    // acquisition. Keeping the original timestamp makes the 90-day TTL expire
    // from the last real acquisition instead of extending on every page view.
    if (!explicitAcquisition && stored && stored.last_touch && referrerState !== "external") {
      return stored.last_touch;
    }
    if (sameSiteNavigation && stored && stored.last_touch && !hasAdvertisingClickId(params) && !paramValue(params, "utm_source") && !paramValue(params, "utm_medium")) {
      attribution = {
        source: stored.last_touch.source,
        medium: stored.last_touch.medium
      };
    }

    var touch = {
      source: attribution.source,
      medium: attribution.medium,
      campaign: paramValue(params, "utm_campaign"),
      term: paramValue(params, "utm_term"),
      content: paramValue(params, "utm_content"),
      page: window.location.pathname || "/",
      referrer: urlWithoutQuery(referrer),
      captured_at: new Date().toISOString()
    };
    ["gclid", "gbraid", "wbraid", "msclkid", "fbclid"].some(function (key) {
      var id = paramValue(params, key);
      if (!id) return false;
      touch.click_id = id;
      touch.click_id_type = key;
      return true;
    });
    return touch;
  }

  function captureAttribution() {
    var stored = readStoredAttribution();
    var touch = currentTouch(stored);
    var attribution = {
      first_touch: stored ? stored.first_touch : touch,
      last_touch: touch
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(attribution));
    } catch (error) {
      // Continue with in-memory attribution when storage is blocked.
    }
    writeSharedAttribution(attribution);
    return attribution;
  }

  function decoratedSignupUrl(rawHref, attribution) {
    try {
      var target = new URL(rawHref, window.location.href);
      if (target.hostname !== "app.propellerpicks.com" || target.pathname !== "/signup") return rawHref;
      Array.from(target.searchParams.keys()).forEach(function (key) {
        if (/^pp_(ft|lt)_/.test(key)) target.searchParams.delete(key);
      });
      [["pp_ft", attribution.first_touch], ["pp_lt", attribution.last_touch]].forEach(function (entry) {
        var prefix = entry[0];
        var touch = entry[1];
        fields.forEach(function (field) {
          if (touch && touch[field]) {
            target.searchParams.set(prefix + "_" + (field === "captured_at" ? "at" : field), touch[field]);
          }
        });
      });
      return target.toString();
    } catch (error) {
      return rawHref;
    }
  }

  // Links are decorated only when a visitor acts on them. Decorating every
  // link at page load put pp_ft_/pp_lt_ query strings into the rendered DOM,
  // and Google indexed those one-off signup URLs.
  function decorateOnInteraction(event) {
    var link = event.target && event.target.closest && event.target.closest('a[href*="app.propellerpicks.com/signup"]');
    if (!link) return;
    link.href = decoratedSignupUrl(link.href, captureAttribution());
  }

  function init() {
    if (initialized) {
      captureAttribution();
      return;
    }
    initialized = true;
    captureAttribution();
    // click: normal and keyboard activation; auxclick: middle-click;
    // contextmenu: "open in new tab" and "copy link" from the menu.
    ["click", "auxclick", "contextmenu"].forEach(function (type) {
      document.addEventListener(type, decorateOnInteraction, true);
    });
  }

  window.ppSignupAttribution = {
    capture: captureAttribution,
    decorateUrl: decoratedSignupUrl,
    init: init
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
