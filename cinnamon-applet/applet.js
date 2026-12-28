const Applet = imports.ui.applet;
const PopupMenu = imports.ui.popupMenu;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const St = imports.gi.St;

const UNITS = [
    { id: "KB/s", label: "KB/s" },
    { id: "MB/s", label: "MB/s" },
    { id: "Mb/s", label: "Mb/s" }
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

        this._unit = this._loadUnit();
        this.set_applet_label("↓ --  ↑ --");
        this.set_applet_tooltip("MintSpeed network monitor");

        this._buildMenu();
        this._startEngine();
    },

    _configDir: function() {
        return GLib.build_filenamev([GLib.get_user_config_dir(), "mintspeed"]);
    },

    _loadUnit: function() {
        try {
            let path = GLib.build_filenamev([this._configDir(), "unit"]);
            let [ok, contents] = GLib.file_get_contents(path);
            if (ok) {
                let value = imports.byteArray.toString(contents).trim();
                if (UNITS.some(u => u.id === value))
                    return value;
            }
        } catch (e) {}
        return "KB/s";
    },

    _saveUnit: function(unit) {
        try {
            GLib.mkdir_with_parents(this._configDir(), 0o755);
            let path = GLib.build_filenamev([this._configDir(), "unit"]);
            GLib.file_set_contents(path, unit);
        } catch (e) {
            global.logError("MintSpeed: could not save unit: " + e);
        }
    },

    _buildMenu: function() {
        this._applet_context_menu.removeAll();

        let heading = new PopupMenu.PopupMenuItem("Display unit", {
            reactive: false,
            activate: false
        });
        this._applet_context_menu.addMenuItem(heading);

        this._unitItems = {};
        UNITS.forEach(unit => {
            let item = new PopupMenu.PopupMenuItem(unit.label);
            item.connect("activate", () => {
                this._unit = unit.id;
                this._saveUnit(unit.id);
                this._refreshLabel();
                this._updateMenuChecks();
            });
            this._applet_context_menu.addMenuItem(item);
            this._unitItems[unit.id] = item;
        });
        this._updateMenuChecks();
    },

    _updateMenuChecks: function() {
        UNITS.forEach(unit => {
            let item = this._unitItems[unit.id];
            item.label.text = (this._unit === unit.id ? "✓  " : "　 ") + unit.label;
        });
    },

    _startEngine: function() {
        let executable = GLib.build_filenamev([
            GLib.get_home_dir(), ".local", "bin", "mintspeed-engine"
        ]);

        try {
            this._process = Gio.Subprocess.new(
                [executable],
                Gio.SubprocessFlags.STDOUT_PIPE
            );
            this._stream = new Gio.DataInputStream({
                base_stream: this._process.get_stdout_pipe()
            });
            this._readNextLine();
        } catch (e) {
            this.set_applet_label("MintSpeed!");
            this.set_applet_tooltip(
                "MintSpeed engine not found. Build and install ~/.local/bin/mintspeed-engine."
            );
            global.logError("MintSpeed: failed to start engine: " + e);
        }
    },

    _readNextLine: function() {
        if (!this._stream)
            return;

        this._stream.read_line_async(
            GLib.PRIORITY_DEFAULT,
            null,
            (stream, result) => {
                try {
                    let [lineBytes] = stream.read_line_finish(result);
                    if (lineBytes === null) {
                        this.set_applet_label("MintSpeed!");
                        return;
                    }

                    let line = imports.byteArray.toString(lineBytes).trim();
                    let parts = line.split(/\s+/);
                    if (parts.length === 2) {
                        this._rx = Math.max(0, Number(parts[0]) || 0);
                        this._tx = Math.max(0, Number(parts[1]) || 0);
                        this._refreshLabel();
                    }
                    this._readNextLine();
                } catch (e) {
                    global.logError("MintSpeed: output read failed: " + e);
                }
            }
        );
    },

    _formatRate: function(bytesPerSecond) {
        if (this._unit === "MB/s")
            return (bytesPerSecond / 1000000).toFixed(2) + " MB/s";
        if (this._unit === "Mb/s")
            return ((bytesPerSecond * 8) / 1000000).toFixed(2) + " Mb/s";
        return (bytesPerSecond / 1000).toFixed(1) + " KB/s";
    },

    _refreshLabel: function() {
        let rx = this._formatRate(this._rx || 0);
        let tx = this._formatRate(this._tx || 0);
        this.set_applet_label("↓ " + rx + "  ↑ " + tx);
        this.set_applet_tooltip(
            "Download: " + rx + "\nUpload: " + tx
        );
    },

    on_applet_removed_from_panel: function() {
        try {
            if (this._process)
                this._process.force_exit();
        } catch (e) {}
    }
};

function main(metadata, orientation, panelHeight, instanceId) {
    return new MintSpeed(metadata, orientation, panelHeight, instanceId);
}
