// The connector's settings, from its arguments and the environment. They decide what an agent may change, so anything
// unclear (an unknown option, a stray word, a missing value, an option given twice) stops the connector. The messages
// don't repeat what was typed unless it looks like a name: apps log them, and it could be a token in the wrong place.

const TAKES_VALUE = ["folder", "github", "branch", "write"], SWITCHES = ["read-only", "check"];
/** A setting an app left as its own `${user_config.x}`. */
export const unfilled = (v) => /^\$\{[^}]*\}$/.test(String(v ?? "").trim());

/** Yes or no for a switch; throws on a word that is neither. */
function yes(value, name) {
  if (/^(1|true|yes|on|y)$/i.test(value)) return true;
  if (/^(0|false|no|off|n)?$/i.test(value)) return false;
  throw Error(`${name} isn't clear. Use true or false.`);
}

/** `--name value`, `--name=value` and the switches, with the environment as the fallback (an app's settings often only have one). */
export function options(argv, env) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([^=]+)(?:=(.*))?$/s.exec(argv[i]), name = m?.[1];
    if (!m) throw Error(`Argument ${i + 1} isn't an option or an option's value. A value with spaces needs quotes around it; write the names in --write with commas and no spaces.`);
    const isSwitch = SWITCHES.includes(name);
    if (!isSwitch && !TAKES_VALUE.includes(name)) throw Error(`${/^[a-z-]{1,20}$/i.test(name) ? `There is no option --${name}` : `Argument ${i + 1} isn't an option I know`}. Use: ${[...TAKES_VALUE, ...SWITCHES].map((n) => `--${n}`).join(", ")}.`);
    if (name in out) throw Error(`--${name} is given twice.`);
    if (m[2] !== undefined) out[name] = m[2];
    else if (isSwitch) out[name] = "true";
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) throw Error(`--${name} needs a value.`);
    else out[name] = argv[++i];
    if (isSwitch && (!out[name].trim() || unfilled(out[name]))) throw Error(`--${name}= has no value. Use --${name} alone, or true or false.`);
  }
  if ("write" in out && (!out.write.trim() || unfilled(out.write))) throw Error("--write names no changes. Name the changes to allow, or say --write none.");
  // An app may pass a setting left empty as "" or as its own unfilled `${user_config.x}`: both mean not set.
  const get = (arg, name) => [out[arg], env[name]].map((v) => String(v ?? "").trim()).find((v) => v && !unfilled(v)) ?? "";
  return {
    folder: get("folder", "COMMONPLACE_FOLDER"),
    github: get("github", "COMMONPLACE_REPO"),
    branch: get("branch", "COMMONPLACE_BRANCH") || "main",
    readOnly: yes(get("read-only", "COMMONPLACE_READ_ONLY"), "Read only"),
    write: get("write", "COMMONPLACE_WRITE"),
    check: yes(out.check ?? "", "--check"),
  };
}
