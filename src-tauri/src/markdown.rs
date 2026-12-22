//! Turns a stored piece into Markdown, for the readable copies in a backup.
//! Backups hold full snapshots too, so this only has to carry the writing itself.

use serde_json::Value;

pub fn piece(title: &str, doc: &Value) -> String {
    let mut notes = Vec::new();
    let mut out = String::new();
    if !title.trim().is_empty() {
        out.push_str(&format!("# {}\n\n", escape(title.trim())));
    }
    out.push_str(&blocks(kids(doc), &mut notes));
    for (i, note) in notes.iter().enumerate() {
        out.push_str(&format!("\n\n[^{}]: {note}", i + 1));
    }
    out.trim_end().to_string() + "\n"
}

fn kids(n: &Value) -> &[Value] {
    n["content"].as_array().map(Vec::as_slice).unwrap_or_default()
}

fn blocks(nodes: &[Value], notes: &mut Vec<String>) -> String {
    nodes.iter().map(|n| block(n, notes)).filter(|b| !b.is_empty()).collect::<Vec<_>>().join("\n\n")
}

fn block(n: &Value, notes: &mut Vec<String>) -> String {
    match n["type"].as_str().unwrap_or_default() {
        "heading" => format!("{} {}", "#".repeat(n["attrs"]["level"].as_u64().unwrap_or(1) as usize), inline(kids(n), notes)),
        "blockquote" => prefix(&blocks(kids(n), notes), "> ", "> "),
        "bulletList" => kids(n).iter().map(|li| prefix(&blocks(kids(li), notes), "- ", "  ")).collect::<Vec<_>>().join("\n"),
        "orderedList" => {
            let start = n["attrs"]["start"].as_u64().unwrap_or(1) as usize;
            let item = |(i, li): (usize, &Value)| {
                let mark = format!("{}. ", start + i);
                prefix(&blocks(kids(li), notes), &mark, &" ".repeat(mark.len()))
            };
            kids(n).iter().enumerate().map(item).collect::<Vec<_>>().join("\n")
        }
        "horizontalRule" => "---".into(),
        "figure" => {
            let caption = inline(kids(n), notes);
            format!("![{caption}](<{IMAGES}/{}>)", n["attrs"]["image"].as_str().unwrap_or_default())
        }
        _ => guard(inline(kids(n), notes)),
    }
}

/// Stands in for the way to the images folder, which depends on how deep the file sits.
pub const IMAGES: &str = "{{images}}";

fn prefix(text: &str, first: &str, rest: &str) -> String {
    let line = |(i, l): (usize, &str)| match (i, l.is_empty()) {
        (0, _) => format!("{first}{l}"),
        (_, true) => rest.trim_end().to_string(),
        _ => format!("{rest}{l}"),
    };
    // `lines` gives nothing for an empty item, which should still show its bullet.
    if text.is_empty() { first.trim_end().to_string() } else { text.lines().enumerate().map(line).collect::<Vec<_>>().join("\n") }
}

/// Neighbouring runs that look the same are joined first: a comment splits text without changing how it looks.
fn inline(nodes: &[Value], notes: &mut Vec<String>) -> String {
    let mut runs: Vec<(String, Vec<(&str, &str)>)> = Vec::new();
    for n in nodes {
        let (text, look) = match n["type"].as_str().unwrap_or_default() {
            "text" => (escape(n["text"].as_str().unwrap_or_default()), look(n)),
            "hardBreak" => ("\\\n".into(), Vec::new()),
            "footnote" => {
                let at = notes.len();
                notes.push(String::new());
                notes[at] = inline(n["attrs"]["note"].as_array().map(Vec::as_slice).unwrap_or_default(), &mut Vec::new());
                (format!("[^{}]", at + 1), Vec::new())
            }
            _ => continue,
        };
        match runs.last_mut() {
            Some(last) if last.1 == look => last.0.push_str(&text),
            _ => runs.push((text, look)),
        }
    }
    runs.into_iter().map(|(text, look)| dress(&text, &look)).collect()
}

fn look(n: &Value) -> Vec<(&str, &str)> {
    let marks = n["marks"].as_array().map(Vec::as_slice).unwrap_or_default();
    let mut look: Vec<_> = marks
        .iter()
        .filter_map(|m| match m["type"].as_str()? {
            t @ ("bold" | "italic" | "strike" | "underline") => Some((t, "")),
            "link" => Some(("link", m["attrs"]["href"].as_str()?)),
            _ => None,
        })
        .collect();
    look.sort_unstable();
    look
}

/// Markdown marks have to touch the words, so spaces at either end stay outside.
fn dress(text: &str, look: &[(&str, &str)]) -> String {
    let core = text.trim();
    if core.is_empty() || look.is_empty() {
        return text.to_string();
    }
    let (lead, tail) = (&text[..text.len() - text.trim_start().len()], &text[text.trim_end().len()..]);
    let dressed = look.iter().fold(core.to_string(), |t, (mark, href)| match *mark {
        "bold" => format!("**{t}**"),
        "italic" => format!("*{t}*"),
        "strike" => format!("~~{t}~~"),
        "underline" => format!("<u>{t}</u>"),
        _ => format!("[{t}](<{href}>)"),
    });
    format!("{lead}{dressed}{tail}")
}

fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if matches!(c, '\\' | '*' | '_' | '[' | ']' | '<' | '`' | '~') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// A paragraph that happens to start like a heading, list or quote.
fn guard(text: String) -> String {
    let digits = text.chars().take_while(char::is_ascii_digit).count();
    if text.starts_with(['#', '>', '-', '+']) {
        format!("\\{text}")
    } else if digits > 0 && text[digits..].starts_with(['.', ')']) {
        format!("{}\\{}", &text[..digits], &text[digits..])
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn p(content: Value) -> Value {
        json!({ "type": "paragraph", "content": content })
    }

    #[test]
    fn a_whole_piece() {
        let doc = json!({ "type": "doc", "content": [
            p(json!([
                { "type": "text", "text": "Plain, " },
                { "type": "text", "text": "bold ", "marks": [{ "type": "bold" }] },
                { "type": "text", "text": "and on", "marks": [{ "type": "bold" }, { "type": "comment", "attrs": { "id": "c" } }] },
                { "type": "footnote", "attrs": { "id": "f", "note": [{ "type": "text", "text": "A note" }] } },
                { "type": "text", "text": "." }
            ])),
            { "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "Lists" }] },
            { "type": "bulletList", "content": [
                { "type": "listItem", "content": [p(json!([{ "type": "text", "text": "one" }])),
                    { "type": "orderedList", "attrs": { "start": 3 }, "content": [{ "type": "listItem", "content": [p(json!([{ "type": "text", "text": "deep" }]))] }] }] },
                { "type": "listItem", "content": [p(json!([]))] }
            ] },
            { "type": "blockquote", "content": [p(json!([{ "type": "text", "text": "a" }])), p(json!([{ "type": "text", "text": "b" }]))] },
            { "type": "figure", "attrs": { "image": "x.png" }, "content": [{ "type": "text", "text": "A desk" }] },
            { "type": "horizontalRule" },
            p(json!([{ "type": "text", "text": "link ", "marks": [{ "type": "link", "attrs": { "href": "https://a.b/c" } }] }, { "type": "text", "text": "end" }]))
        ] });
        assert_eq!(
            piece("My *title*", &doc),
            "# My \\*title\\*\n\nPlain, **bold and on**[^1].\n\n## Lists\n\n- one\n\n  3. deep\n-\n\n> a\n>\n> b\n\n\
             ![A desk](<{{images}}/x.png>)\n\n---\n\n[link](<https://a.b/c>) end\n\n[^1]: A note\n"
        );
    }

    #[test]
    fn ordinary_text_never_turns_into_markup() {
        let doc = |t: &str| json!({ "content": [p(json!([{ "type": "text", "text": t }]))] });
        assert_eq!(piece("", &doc("1984. A year")), "1984\\. A year\n");
        assert_eq!(piece("", &doc("# not a heading")), "\\# not a heading\n");
        assert_eq!(piece("", &doc("a_b <i>")), "a\\_b \\<i>\n");
        assert_eq!(piece("", &json!({})), "\n");
    }
}
