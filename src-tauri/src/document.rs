use std::{ffi::OsStr, fs, path::Path};

use serde::Serialize;

pub const MARKDOWN_EXTENSIONS: [&str; 3] = ["md", "markdown", "mdx"];

#[derive(Serialize)]
pub struct Document {
    pub path: String,
    pub name: String,
    pub content: String,
}

pub fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .is_some_and(|ext| MARKDOWN_EXTENSIONS.contains(&ext.to_lowercase().as_str()))
}

pub fn load_document(path: &Path) -> Result<Document, String> {
    if !is_markdown(path) {
        return Err("This is not a Markdown file (.md, .markdown or .mdx).".into());
    }

    let bytes = fs::read(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(Document {
        path: path.to_string_lossy().into_owned(),
        name: path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        // Some Windows editors add a BOM at the start of the file.
        content: text.trim_start_matches('\u{feff}').to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_folder;

    #[test]
    fn reads_markdown_and_strips_bom() {
        let path = temp_folder("bom").join("Café.MD");
        fs::write(&path, "\u{feff}# Résumé").unwrap();
        let doc = load_document(&path).unwrap();
        assert_eq!(doc.content, "# Résumé");
        assert_eq!(doc.name, "Café.MD");
    }

    #[test]
    fn rejects_other_files() {
        assert!(load_document(Path::new("secret.env")).is_err());
    }
}
