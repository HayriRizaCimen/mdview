//! Turning command-line arguments into markdown file paths.

use std::path::{Path, PathBuf};

pub const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd", "mkdn", "mdx"];

/// Files to open from an argv list (argv[0] is the executable and is skipped).
/// Relative paths are resolved against `cwd`; flags and missing files are ignored.
/// Used both at startup and for argv forwarded by the single-instance plugin.
pub fn files_from_args<I, S>(args: I, cwd: &Path) -> Vec<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .skip(1)
        .filter_map(|a| {
            let a = a.as_ref();
            if a.is_empty() || a.starts_with('-') {
                return None;
            }
            // Some launchers hand over file:// URLs instead of paths.
            let p = file_url_to_path(a).unwrap_or_else(|| PathBuf::from(a));
            let p = if p.is_absolute() { p } else { cwd.join(p) };
            p.is_file().then(|| p.canonicalize().map(strip_unc).unwrap_or(p))
        })
        .collect()
}

/// Directories in an argv list (folder mode), resolved like `files_from_args`.
pub fn dirs_from_args<I, S>(args: I, cwd: &Path) -> Vec<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .skip(1)
        .filter_map(|a| {
            let a = a.as_ref();
            if a.is_empty() || a.starts_with('-') {
                return None;
            }
            let p = file_url_to_path(a).unwrap_or_else(|| PathBuf::from(a));
            let p = if p.is_absolute() { p } else { cwd.join(p) };
            p.is_dir().then(|| p.canonicalize().map(strip_unc).unwrap_or(p))
        })
        .collect()
}

/// `file:///home/a%20b.md` → `/home/a b.md`; `file:///C:/x.md` → `C:/x.md`.
pub fn file_url_to_path(s: &str) -> Option<PathBuf> {
    let rest = s.strip_prefix("file://")?;
    let rest = rest.strip_prefix("localhost").unwrap_or(rest);
    let decoded = percent_decode(rest);
    let b = decoded.as_bytes();
    // "/C:/..." → "C:/..."
    if b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':' {
        return Some(PathBuf::from(&decoded[1..]));
    }
    Some(PathBuf::from(decoded))
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(b) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `canonicalize` on Windows returns `\\?\C:\…`; the webview and users expect `C:\…`.
pub fn strip_unc(p: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = p.to_string_lossy();
        if let Some(rest) = s.strip_prefix(r"\\?\") {
            if !rest.starts_with("UNC\\") {
                return PathBuf::from(rest);
            }
        }
    }
    p
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn picks_existing_files_and_skips_flags() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("a.md"), "# a").unwrap();
        fs::create_dir(dir.path().join("sub")).unwrap();
        fs::write(dir.path().join("sub/b c.md"), "# b").unwrap();

        let args = ["mdview.exe", "--flag", "a.md", "missing.md", "sub/b c.md", "sub", ""];
        let got = files_from_args(args, dir.path());
        let names: Vec<_> = got.iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
        assert_eq!(names, ["a.md", "b c.md"]);
        assert!(got.iter().all(|p| p.is_absolute()));
    }

    #[test]
    fn picks_directories_for_folder_mode() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("notes")).unwrap();
        fs::write(dir.path().join("a.md"), "#").unwrap();
        let got = dirs_from_args(["exe", "notes", "a.md", "--x"], dir.path());
        assert_eq!(got.len(), 1);
        assert!(got[0].ends_with("notes"));
        assert!(files_from_args(["exe", "notes"], dir.path()).is_empty());
    }

    #[test]
    fn accepts_absolute_paths_regardless_of_cwd() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("x.md");
        fs::write(&f, "x").unwrap();
        let got = files_from_args(["exe".to_string(), f.to_string_lossy().into_owned()], Path::new("/nonexistent"));
        assert_eq!(got.len(), 1);
    }

    #[test]
    fn converts_file_urls() {
        assert_eq!(file_url_to_path("file:///home/a%20b.md"), Some(PathBuf::from("/home/a b.md")));
        assert_eq!(file_url_to_path("file:///C:/notes/%C3%B6zet.md"), Some(PathBuf::from("C:/notes/özet.md")));
        assert_eq!(file_url_to_path("file://localhost/tmp/x.md"), Some(PathBuf::from("/tmp/x.md")));
        assert_eq!(file_url_to_path("/tmp/x.md"), None);
    }

    #[cfg(unix)]
    #[test]
    fn accepts_file_urls() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("with space.md");
        fs::write(&f, "x").unwrap();
        let url = format!("file://{}", f.to_string_lossy().replace(' ', "%20"));
        let got = files_from_args(["exe".to_string(), url], Path::new("/"));
        assert_eq!(got.len(), 1);
    }
}
