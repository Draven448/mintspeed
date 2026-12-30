const Applet = imports.ui.applet;
const PopupMenu = imports.ui.popupMenu;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;

const UNITS = ["KB/s", "MB/s", "Mb/s"];
const LIMITS = [
    ["0", "Off"],
    ["500000000", "500 MB"],
    ["1000000000", "1 GB"],
    ["2000000000", "2 GB"],
    ["5000000000", "5 GB"],
    ["10000000000", "10 GB"]
];

function MintSpeed(metadata, orientation, panelHeight, instanceId) {
    this._init(metadata, orientation, panelHeight, instanceId);
}

MintSpeed.prototype = {
    __proto__: Applet.TextApplet.prototype,

    _init: function(metadata, orientation, panelHeight, instanceId) {
        Applet.TextApplet.prototype._init.call(
            this, orientation, panelHeight, instanceId
        );
        this._unit = this._readSetting("unit", "KB/s");
        this._limit = this._readSetting("limit_bytes", "1000000000");
        this._rx = 0;
        this._tx = 0;
        this._peakRx = 0;
        this._peakTx = 0;
        this._dailyRx = 0;
        this._dailyTx = 0;
        this._iface = "-";
        this._ip = "-";
        this._histRx = [];
        this._histTx = [];
        this.set_applet_label("↓ --  ↑ --");
        this.set_applet_tooltip("MintSpeed network monitor");
        this._makeMenu();
        this._startEngine();
    },

    _dir: function() {
        return GLib.build_filenamev([GLib.get_user_config_dir(), "mintspeed"]);
    },

    _readSetting: function(name, fallback) {
        try {
            let path = GLib.build_filenamev([this._dir(), name]);
            let [ok, contents] = GLib.file_get_contents(path);
            if (ok) {
                return imports.byteArray.toString(contents).trim();
            }
        } catch (e) {}
        return fallback;
    },

    _writeSetting: function(name, value) {
        try {
            GLib.mkdir_with_parents(this._dir(), 0o755);
            let path = GLib.build_filenamev([this._dir(), name]);
            GLib.file_set_contents(path, String(value));
        } catch (e) {
            global.logError("MintSpeed settings: " + e);
        }
    },

    _makeMenu: function() {
        this._applet_context_menu.removeAll();
        this._labels = {};
        this._info("Download · 60s", "graphRx");
        this._info("Upload · 60s", "graphTx");
        this._applet_context_menu.addMenuItem(
            new PopupMenu.PopupSeparatorMenuItem()
        );
        this._info("Today downloaded", "todayRx");
        this._info("Today uploaded", "todayTx");
        this._info("Peak download", "peakRx");
        this._info("Peak upload", "peakTx");
        this._info("Interface", "iface");
        this._info("IPv4 address", "ip");

        this._applet_context_menu.addMenuItem(
            new PopupMenu.PopupSeparatorMenuItem()
        );
        this._applet_context_menu.addMenuItem(
            new PopupMenu.PopupMenuItem("Display unit", {
                reactive: false,
                activate: false
            })
        );
        this._unitItems = {};
        UNITS.forEach(unit => {
            let item = new PopupMenu.PopupMenuItem(unit);
            item.connect("activate", () => {
                this._unit = unit;
                this._writeSetting("unit", unit);
                this._refresh();
                this._checks();
            });
            this._applet_context_menu.addMenuItem(item);
            this._unitItems[unit] = item;
        });

        this._applet_context_menu.addMenuItem(
            new PopupMenu.PopupSeparatorMenuItem()
        );
        this._applet_context_menu.addMenuItem(
            new PopupMenu.PopupMenuItem("Daily data alert", {
                reactive: false,
                activate: false
            })
        );
        this._limitItems = {};
        LIMITS.forEach(([value, label]) => {
            let item = new PopupMenu.PopupMenuItem(label);
            item.connect("activate", () => {
                this._limit = value;
                this._writeSetting("limit_bytes", value);
                this._checks();
            });
            this._applet_context_menu.addMenuItem(item);
            this._limitItems[value] = item;
        });
        this._checks();
        this._updateMenu();
    },

    _info: function(title, key) {
        let item = new PopupMenu.PopupMenuItem(title + ": --", {
            reactive: false,
            activate: false
        });
        this._applet_context_menu.addMenuItem(item);
        this._labels[key] = item.label;
    },

    _checks: function() {
        UNITS.forEach(unit => {
            this._unitItems[unit].label.text =
                (this._unit === unit ? "✓  " : "   ") + unit;
        });
        LIMITS.forEach(([value, label]) => {
            this._limitItems[value].label.text =
                (this._limit === value ? "✓  " : "   ") + label;
        });
    },

    _rate: function(bytesPerSecond) {
        if (this._unit === "MB/s")
            return (bytesPerSecond / 1000000).toFixed(2) + " MB/s";
        if (this._unit === "Mb/s")
            return ((bytesPerSecond * 8) / 1000000).toFixed(2) + " Mb/s";
        return (bytesPerSecond / 1000).toFixed(1) + " KB/s";
    },

    _data: function(bytes) {
        if (bytes >= 1000000000)
            return (bytes / 1000000000).toFixed(2) + " GB";
        if (bytes >= 1000000)
            return (bytes / 1000000).toFixed(1) + " MB";
        if (bytes >= 1000)
            return (bytes / 1000).toFixed(1) + " KB";
        return bytes + " B";
    },

    _spark: function(values) {
        const bars = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
        if (!values.length) return "—";
        let max = Math.max.apply(null, values);
        return values.map(value =>
            bars[max > 0
                ? Math.min(7, Math.floor(value / max * 7))
                : 0]
        ).join("");
    },

    _refresh: function() {
        let rx = this._rate(this._rx);
        let tx = this._rate(this._tx);
        this.set_applet_label("↓ " + rx + "  ↑ " + tx);
        this.set_applet_tooltip(
            "Download: " + rx + "\nUpload: " + tx
        );
    },

    _updateMenu: function() {
        if (!this._labels) return;
        this._labels.graphRx.text =
            "Download · 60s: " + this._spark(this._histRx);
        this._labels.graphTx.text =
            "Upload · 60s: " + this._spark(this._histTx);
        this._labels.todayRx.text =
            "Today downloaded: " + this._data(this._dailyRx);
        this._labels.todayTx.text =
            "Today uploaded: " + this._data(this._dailyTx);
        this._labels.peakRx.text =
            "Peak download: " + this._rate(this._peakRx);
        this._labels.peakTx.text =
            "Peak upload: " + this._rate(this._peakTx);
        this._labels.iface.text = "Interface: " + this._iface;
        this._labels.ip.text = "IPv4 address: " + this._ip;
    },

    _startEngine: function() {
        let bin = GLib.build_filenamev([
            GLib.get_home_dir(), ".local", "bin", "mintspeed-engine"
        ]);
        try {
            this._proc = Gio.Subprocess.new(
                [bin],
                Gio.SubprocessFlags.STDOUT_PIPE
            );
            this._stream = new Gio.DataInputStream({
                base_stream: this._proc.get_stdout_pipe()
            });
            this._readLine();
        } catch (e) {
            this.set_applet_label("MintSpeed!");
            this.set_applet_tooltip(
                "Engine unavailable. Re-run the MintSpeed 2.0 installer."
            );
            global.logError("MintSpeed engine: " + e);
        }
    },

    _readLine: function() {
        if (!this._stream) return;
        this._stream.read_line_async(
            GLib.PRIORITY_DEFAULT,
            null,
            (stream, result) => {
                try {
                    let [bytes] = stream.read_line_finish(result);
                    if (bytes === null) {
                        this.set_applet_label("MintSpeed!");
                        return;
                    }
                    let fields =
                        imports.byteArray.toString(bytes).trim().split("\t");
                    if (fields.length >= 9) {
                        this._rx = Number(fields[0]) || 0;
                        this._tx = Number(fields[1]) || 0;
                        this._peakRx = Number(fields[2]) || 0;
                        this._peakTx = Number(fields[3]) || 0;
                        this._dailyRx = Number(fields[4]) || 0;
                        this._dailyTx = Number(fields[5]) || 0;
                        this._iface = fields[6] || "-";
                        this._ip = fields[7] || "-";
                        this._histRx.push(this._rx);
                        this._histTx.push(this._tx);
                        if (this._histRx.length > 60)
                            this._histRx.shift();
                        if (this._histTx.length > 60)
                            this._histTx.shift();
                        this._refresh();
                        this._updateMenu();
                    }
                    this._readLine();
                } catch (e) {
                    global.logError("MintSpeed stream: " + e);
                }
            }
        );
    },

    on_applet_removed_from_panel: function() {
        try {
            if (this._proc)
                this._proc.force_exit();
        } catch (e) {}
    }
};

function main(metadata, orientation, panelHeight, instanceId) {
    return new MintSpeed(metadata, orientation, panelHeight, instanceId);
}
