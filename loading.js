/* Atlantis CWRP loading screen.
 *
 * Garry's Mod calls the global functions at the bottom of this file while a
 * player joins (GameDetails, SetStatusChanged, DownloadingFile,
 * SetFilesTotal, SetFilesNeeded). It never reports bytes, so the Workshop
 * progress is built from the real per-item download sizes in sizes.js:
 * whenever the game names an item (by its Workshop ID or its title), the
 * item before it counts as arrived.
 *
 * URL options:
 *   ?debug=1  show every call the game makes (for working out its messages)
 *   ?demo=1   play a simulated join in a normal browser
 *
 * Plain ES5 on purpose: some Garry's Mod branches load this in an old
 * embedded browser.
 */
(function () {
	"use strict";

	var CONFIG = {
		serverName: "Atlantis CWRP",
		tagline: "CLONE WARS · Semi-Serious",
		version: "v0.1",
		// Backgrounds, shuffled. Each is a file name, or { src, credit, position }:
		//   credit    shown small in the bottom-right corner while it's up
		//   position  which part stays in frame when the screen crops it
		//             (CSS background-position, e.g. "center bottom")
		slides: [
			"img/attes.jpg", "img/501st.jpg", "img/clones.jpg", "img/kaashyk.jpg",
			"img/venators.jpg",
			{ src: "img/mustafar.jpg", credit: "Art by A. McBride", position: "center bottom" },
			"img/trenches.jpg", "img/rain.jpg"
		],
		slideSeconds: 7,
		manifestRows: 8,

		// Names for the server's maps, by the map's file name (lowercase).
		//   name      what players see instead of the file name
		//   subtitle  optional line under it (a planet, a ship class...)
		//   image     optional background shown first while on that map
		// A map that isn't listed here still gets a tidied-up name: the
		// rp_/gm_ prefix, version tags like _v3 or _final, and the
		// underscores are dropped ("rp_venator_v3" shows as "Venator").
		maps: {
			"rp_venator_v3": { name: "Venator-class Star Destroyer", subtitle: "Republic Navy · In orbit" },
			"rp_arquitens_swt": { name: "Arquitens Atlantis" }
		}
	};

	// ------------------------------------------------------------------ helpers
	function $(id) { return document.getElementById(id); }
	function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
	function hasClass(el, c) { return (" " + el.className + " ").indexOf(" " + c + " ") >= 0; }
	function addClass(el, c) { if (!hasClass(el, c)) el.className = (el.className + " " + c).replace(/^\s+/, ""); }
	function removeClass(el, c) { el.className = (" " + el.className + " ").replace(" " + c + " ", " ").replace(/^\s+|\s+$/g, ""); }
	function param(name) {
		var m = new RegExp("[?&]" + name + "=([^&]*)").exec(window.location.search);
		return m ? decodeURIComponent(m[1]) : null;
	}
	function fmtBytes(n) {
		var units = ["B", "KB", "MB", "GB", "TB"], i = 0;
		while (n >= 1000 && i < units.length - 1) { n /= 1024; i++; }
		return (i === 0 ? n : n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)) + " " + units[i];
	}
	function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }

	// Scale everything off the window: 1rem = 16px at 1920x1080.
	function fitRem() {
		var k = Math.min(window.innerHeight / 1080, window.innerWidth / 1920);
		document.documentElement.style.fontSize = (16 * Math.max(k, 0.5)) + "px";
	}
	fitRem();
	window.onresize = fitRem;

	// ------------------------------------------------------------------ debug log
	var debugging = param("debug") === "1";
	var logLines = [];
	if (debugging) addClass(document.body, "debugging");
	function log(name, args) {
		if (!debugging) return;
		var parts = [];
		for (var i = 0; i < args.length; i++) parts.push(JSON.stringify(args[i]));
		var t = new Date();
		var stamp = ("0" + t.getMinutes()).slice(-2) + ":" + ("0" + t.getSeconds()).slice(-2) + "." + ("00" + t.getMilliseconds()).slice(-3);
		logLines.push(stamp + "  " + name + "(" + parts.join(", ") + ")");
		if (logLines.length > 45) logLines.shift();
		$("debug").textContent = logLines.join("\n");
	}

	// ------------------------------------------------------------------ slides
	var slideEls = [$("slideA"), $("slideB")], slideFront = 0, slideIndex = -1;
	function asSlide(s) { return typeof s === "string" ? { src: s } : s; }
	var order = [];
	for (var p = 0; p < CONFIG.slides.length; p++) order.push(asSlide(CONFIG.slides[p]));
	order.sort(function () { return Math.random() - 0.5; });
	for (p = 0; p < order.length; p++) { var img = new Image(); img.src = order[p].src; }
	function nextSlide() {
		if (!order.length) return;
		slideIndex = (slideIndex + 1) % order.length;
		var slide = order[slideIndex];
		var incoming = slideEls[1 - slideFront], outgoing = slideEls[slideFront];
		removeClass(incoming, "on");
		incoming.style.backgroundImage = "url('" + slide.src + "')";
		incoming.style.backgroundPosition = slide.position || "center";
		incoming.style.webkitTransformOrigin = incoming.style.transformOrigin = slide.position || "center";
		setText("creditText", slide.credit || "");
		void incoming.offsetWidth; // restart the zoom
		addClass(incoming, "on");
		removeClass(outgoing, "on");
		slideFront = 1 - slideFront;
	}
	nextSlide();
	setInterval(nextSlide, CONFIG.slideSeconds * 1000);

	// ------------------------------------------------------------------ content data
	var DATA = window.WORKSHOP_SIZES || { items: [], generated: "" };
	var items = DATA.items.slice().sort(function (a, b) { return b.download - a.download; });
	var byId = {}, byTitle = [], totalBytes = 0, diskBytes = 0;
	for (var i = 0; i < items.length; i++) {
		var it = items[i];
		it.key = norm(it.title);
		byId[it.id] = it;
		if (it.key.length >= 5) byTitle.push(it);
		totalBytes += it.download;
		diskBytes += it.disk || it.download; // older direct-file items: at least their download
	}
	byTitle.sort(function (a, b) { return b.key.length - a.key.length; }); // longest title wins

	// Which item does a message from the game refer to?
	function findItem(text) {
		var ids = String(text).match(/\d{6,}/g);
		if (ids) for (var j = 0; j < ids.length; j++) if (byId[ids[j]]) return byId[ids[j]];
		var n = norm(text);
		if (n.length < 5) return null;
		for (var k = 0; k < byTitle.length; k++) if (n.indexOf(byTitle[k].key) >= 0) return byTitle[k];
		return null;
	}

	// ------------------------------------------------------------------ state
	var STAGE_CONNECT = 0, STAGE_WORKSHOP = 1, STAGE_FILES = 2, STAGE_DEPLOY = 3;
	var stage = STAGE_CONNECT;
	var current = null, doneBytes = 0, doneCount = 0, workshopDone = false;
	var filesTotal = 0, filesNeeded = 0, lastFile = "";

	function setStage(s) {
		if (s < stage) return;
		if (s > STAGE_WORKSHOP && !workshopDone) finishWorkshop();
		stage = s;
		var els = $("stages").getElementsByTagName("div");
		for (var j = 0; j < els.length; j++) {
			var n = +els[j].getAttribute("data-stage");
			removeClass(els[j], "active"); removeClass(els[j], "done");
			if (n < stage) addClass(els[j], "done");
			if (n === stage) addClass(els[j], "active");
		}
		render();
	}

	function markArrived(item) {
		if (!item || item.arrived) return;
		item.arrived = true;
		doneBytes += item.download;
		doneCount++;
	}

	function onItem(item) {
		if (item === current || item.arrived) return;
		if (current) markArrived(current);
		current = item;
		setStage(STAGE_WORKSHOP);
		render();
	}

	// Everything not seen was already on the player's machine.
	function finishWorkshop() {
		if (current) markArrived(current);
		current = null;
		workshopDone = true;
		for (var j = 0; j < items.length; j++) items[j].arrivedOrCached = true;
	}

	// ------------------------------------------------------------------ drawing
	function render() {
		var title, sub, fill, bytesHtml, countText;

		if (stage === STAGE_WORKSHOP && current) {
			title = current.title;
			sub = fmtBytes(current.download) + " download" + (current.disk ? " · " + fmtBytes(current.disk) + " on disk" : "");
			fill = totalBytes ? (doneBytes + current.download * 0.5) / totalBytes : 0;
			bytesHtml = fmtBytes(doneBytes) + ' <span class="dim">of ' + fmtBytes(totalBytes) + " downloaded</span>";
			countText = (doneCount + 1) + " / " + items.length + " items";
		} else if (stage === STAGE_FILES) {
			title = lastFile ? lastFile.split("/").pop() : "Server files";
			sub = "Fetching files straight from the server";
			var got = filesTotal ? filesTotal - filesNeeded : 0;
			fill = filesTotal ? got / filesTotal : 0.5;
			bytesHtml = workshopDone ? 'Workshop content <span class="dim">ready</span>' : "&nbsp;";
			countText = filesTotal ? got + " / " + filesTotal + " files" : "";
		} else if (stage === STAGE_DEPLOY) {
			title = "Deploying";
			sub = "Starting up on " + (mapName || "the server");
			fill = 1;
			bytesHtml = 'All content <span class="dim">ready</span>';
			countText = "";
		} else {
			title = "Establishing link…";
			sub = "Only " + fmtBytes(totalBytes) + " to download · less if you have some of it already";
			fill = 0.02;
			bytesHtml = "&nbsp;";
			countText = items.length + " Workshop items";
		}

		setText("currentTitle", title);
		setText("currentSub", sub);
		$("barFill").style.width = (Math.min(1, Math.max(0, fill)) * 100).toFixed(2) + "%";
		$("bytesText").innerHTML = bytesHtml;
		setText("itemsText", countText);
		renderManifest();
	}

	var manifestBuilt = false, manifestRows = [];
	function renderManifest() {
		var shown = items.slice(0, CONFIG.manifestRows);
		if (!manifestBuilt) {
			var list = $("manifestList"), html = "";
			for (var j = 0; j < shown.length; j++) {
				html += '<div class="row"><span class="mark"></span><span class="t"></span><span class="s"></span></div>';
			}
			list.innerHTML = html;
			manifestRows = list.getElementsByTagName("div");
			for (var r = 0; r < shown.length; r++) {
				manifestRows[r].getElementsByTagName("span")[1].textContent = shown[r].title;
				manifestRows[r].getElementsByTagName("span")[2].textContent = fmtBytes(shown[r].download);
			}
			var rest = items.length - shown.length;
			setText("manifestFoot", (rest > 0 ? "+ " + rest + " more items" : "") +
				(DATA.generated ? (rest > 0 ? " · " : "") + "sizes from " + DATA.generated : ""));
			setText("totalBig", fmtBytes(totalBytes));
			$("totalNote").innerHTML = "Compressed for the trip: it unpacks to <b>" + fmtBytes(diskBytes) +
				"</b> on disk. Anything you already have is skipped.";
			manifestBuilt = true;
		}
		for (var k = 0; k < shown.length; k++) {
			var row = manifestRows[k], it2 = shown[k];
			row.className = "row" + (it2 === current ? " active" : (it2.arrived || it2.arrivedOrCached ? " done" : ""));
		}
		setText("manifestCount", (workshopDone ? items.length : doneCount) + " / " + items.length);
	}

	// ------------------------------------------------------------------ the game's calls
	var mapName = "";

	// Which stage a status line belongs to. Matched loosely, since the exact
	// wording differs between game versions: run with ?debug=1 to see it.
	function stageFromText(t) {
		var s = String(t).toLowerCase();
		if (/workshop complete|mounting/.test(s)) return STAGE_FILES;
		if (/lua|client info|starting|precach|spawning|sending|parsing/.test(s)) return STAGE_DEPLOY;
		if (/workshop|addon/.test(s)) return STAGE_WORKSHOP;
		if (/download/.test(s)) return STAGE_FILES;
		return -1;
	}

	// "rp_venator_v3" -> "Venator", for maps not in CONFIG.maps.
	var MAP_PREFIX = /^(rp|gm|sw|swrp|cwrp|cw|ttt|cs|de|dm|mu|zs|sb|bhop|surf|ph|jb|dr)_/;
	var MAP_TAG = /^(v\d+[a-z0-9]*|\d+|final\d*|fix|fixed|beta\d*|b\d+|alpha\d*|a\d+|rc\d*|wip|test|hdr|ldr|new|remake|edit(ed)?)$/;
	function tidyMapName(file) {
		var words = String(file).toLowerCase().replace(MAP_PREFIX, "").split(/[_\-\s]+/);
		while (words.length > 1 && MAP_TAG.test(words[words.length - 1])) words.pop();
		for (var j = 0; j < words.length; j++) words[j] = words[j].charAt(0).toUpperCase() + words[j].slice(1);
		return words.join(" ") || String(file);
	}
	function mapInfo(file) {
		var key = String(file || "").toLowerCase();
		var entry = CONFIG.maps[key] || {};
		return { name: entry.name || tidyMapName(key), subtitle: entry.subtitle || "", image: entry.image || "" };
	}

	window.GameDetails = function (servername, serverurl, mapname, maxplayers, steamid, gamemode, volume, language) {
		log("GameDetails", arguments);
		var info = mapInfo(mapname);
		mapName = mapname ? info.name : "";
		setText("mapName", mapname ? info.name.toUpperCase() : "—");
		var sub = [];
		if (info.subtitle) sub.push(info.subtitle);
		if (gamemode) sub.push(gamemode);
		if (maxplayers) sub.push(maxplayers + " slots");
		setText("gamemode", sub.join(" · "));
		if (info.image) { order.unshift(asSlide(info.image)); slideIndex = -1; nextSlide(); }
		setText("footerText", "Linking to " + (servername || CONFIG.serverName));
	};

	window.SetStatusChanged = function (status) {
		log("SetStatusChanged", arguments);
		setText("statusText", status || " ");
		var item = findItem(status);
		if (item) return onItem(item);
		var s = stageFromText(status);
		if (/workshop complete/i.test(status)) finishWorkshop();
		if (s >= 0) setStage(s); else render();
	};

	window.DownloadingFile = function (fileName) {
		log("DownloadingFile", arguments);
		var item = findItem(fileName);
		if (item) return onItem(item);
		lastFile = String(fileName || "");
		setText("statusText", "Downloading " + lastFile);
		setStage(STAGE_FILES);
		render();
	};

	window.SetFilesTotal = function (total) {
		log("SetFilesTotal", arguments);
		filesTotal = +total || 0;
		render();
	};

	window.SetFilesNeeded = function (needed) {
		log("SetFilesNeeded", arguments);
		filesNeeded = +needed || 0;
		render();
	};

	// ------------------------------------------------------------------ start
	setText("serverName", CONFIG.serverName.toUpperCase());
	setText("tagline", CONFIG.tagline.toUpperCase());
	setText("versionText", CONFIG.version);
	setStage(STAGE_CONNECT);

	// ?demo=1: a pretend join, for looking at the page in a normal browser.
	// The messages are made up; the real ones come from the game.
	if (param("demo") === "1") {
		var steps = [], t = 600;
		var at = function (ms, fn) { steps.push([t += ms, fn]); };
		at(0, function () { window.GameDetails("Atlantis CWRP | Clone Wars RP", "", "rp_venator_v3", 64, "76561190000000000", "SW Tactical", 1, "en"); });
		at(900, function () { window.SetStatusChanged("Retrieving server info..."); });
		var picks = items.slice(0, 6).concat(items.slice(20, 23));
		for (var d = 0; d < picks.length; d++) {
			(function (x) { at(1700, function () { window.SetStatusChanged("Downloading Workshop item '" + x.title + "'"); }); })(picks[d]);
		}
		at(1400, function () { window.SetStatusChanged("Workshop Complete"); });
		at(400, function () { window.SetFilesTotal(12); window.SetFilesNeeded(12); });
		for (var f = 11; f >= 0; f--) {
			(function (n) { at(260, function () { window.DownloadingFile("materials/swtactical/ranks/rank_" + n + ".png"); window.SetFilesNeeded(n); }); })(f);
		}
		at(700, function () { window.SetStatusChanged("Sending client info..."); });
		at(1200, function () { window.SetStatusChanged("Starting Lua..."); });
		if (param("loop") === "1") at(5000, function () { window.location.reload(); });
		for (var q = 0; q < steps.length; q++) setTimeout(steps[q][1], steps[q][0]);
	}
})();
