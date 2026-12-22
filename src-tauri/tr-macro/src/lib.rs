use proc_macro::{Delimiter, Group, Ident, Literal, Punct, Spacing, Span, TokenStream, TokenTree};

#[proc_macro]
pub fn tr(input: TokenStream) -> TokenStream {
    match parse(input) {
        Ok(call) => call.formatted(),
        Err(message) => failure(&message),
    }
}

#[proc_macro]
pub fn tr_str(input: TokenStream) -> TokenStream {
    match parse(input) {
        Ok(call) => call.fixed(),
        Err(message) => failure(&message),
    }
}

struct Arg {
    name: Option<String>,
    tokens: TokenStream,
}

struct Call {
    fr: Literal,
    en: Literal,
    args: Vec<Arg>,
}

struct Hole {
    name: String,
    spec: String,
}

fn parse(input: TokenStream) -> Result<Call, String> {
    let mut parts = split(input).into_iter();
    let fr = parts.next().and_then(literal).ok_or("tr! : texte français attendu en premier")?;
    let en = parts.next().and_then(literal).ok_or("tr! : texte anglais attendu en second")?;
    let args = parts.map(|tokens| Arg { name: name_of(&tokens), tokens }).collect();
    Ok(Call { fr, en, args })
}

fn split(input: TokenStream) -> Vec<TokenStream> {
    let mut parts = Vec::new();
    let mut current: Vec<TokenTree> = Vec::new();
    for token in input {
        if matches!(&token, TokenTree::Punct(p) if p.as_char() == ',') {
            parts.push(current.drain(..).collect());
        } else {
            current.push(token);
        }
    }
    if !current.is_empty() {
        parts.push(current.into_iter().collect());
    }
    parts
}

fn literal(tokens: TokenStream) -> Option<Literal> {
    let mut tokens = tokens.into_iter();
    let first = tokens.next()?;
    if tokens.next().is_some() {
        return None;
    }
    match first {
        TokenTree::Literal(l) if l.to_string().starts_with('"') => Some(l),
        TokenTree::Group(g) if g.delimiter() == Delimiter::None => literal(g.stream()),
        _ => None,
    }
}

fn name_of(tokens: &TokenStream) -> Option<String> {
    let mut tokens = tokens.clone().into_iter();
    match (tokens.next()?, tokens.next()?) {
        (TokenTree::Ident(name), TokenTree::Punct(p)) if p.as_char() == '=' && p.spacing() == Spacing::Alone => Some(name.to_string()),
        _ => None,
    }
}

fn unescape(source: &str) -> String {
    let inner = &source[1..source.len() - 1];
    let mut out = String::with_capacity(inner.len());
    let mut chars = inner.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('t') => out.push('\t'),
            Some('0') => out.push('\0'),
            Some('u') => {
                let code: String = chars.by_ref().skip(1).take_while(|c| *c != '}').filter(|c| *c != '_').collect();
                out.extend(u32::from_str_radix(&code, 16).ok().and_then(char::from_u32));
            }
            Some('x') => {
                let code: String = chars.by_ref().take(2).collect();
                out.extend(u32::from_str_radix(&code, 16).ok().and_then(char::from_u32));
            }
            Some('\n') => while chars.next_if(|c| c.is_whitespace()).is_some() {},
            Some(other) => out.push(other),
            None => {}
        }
    }
    out
}

fn holes(template: &str) -> Vec<Hole> {
    let mut found = Vec::new();
    let mut next = 0;
    let mut chars = template.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '{' || chars.next_if_eq(&'{').is_some() {
            continue;
        }
        let inside: String = chars.by_ref().take_while(|c| *c != '}').collect();
        let (name, spec) = inside.split_once(':').map_or((inside.as_str(), ""), |(n, s)| (n, s));
        let name = match name.trim() {
            "" => {
                next += 1;
                (next - 1).to_string()
            }
            name => name.to_string(),
        };
        if !found.iter().any(|h: &Hole| h.name == name) {
            found.push(Hole { name, spec: spec.to_string() });
        }
    }
    found
}

fn failure(message: &str) -> TokenStream {
    let text = Literal::string(message);
    [ident("compile_error"), punct('!'), group(Delimiter::Parenthesis, TokenTree::from(text).into())].into_iter().collect()
}

fn ident(name: &str) -> TokenTree {
    Ident::new(name, Span::call_site()).into()
}

fn punct(c: char) -> TokenTree {
    Punct::new(c, Spacing::Alone).into()
}

fn group(delimiter: Delimiter, tokens: TokenStream) -> TokenTree {
    Group::new(delimiter, tokens).into()
}

fn code(source: &str) -> TokenStream {
    source.parse().unwrap_or_default()
}

fn block(tokens: impl IntoIterator<Item = TokenStream>) -> TokenStream {
    TokenStream::from(group(Delimiter::Brace, tokens.into_iter().collect()))
}

fn format_call(text: Literal, args: &[&Arg]) -> TokenStream {
    let mut inside: Vec<TokenStream> = vec![TokenTree::from(text).into()];
    for arg in args {
        inside.push(TokenTree::from(Punct::new(',', Spacing::Alone)).into());
        inside.push(arg.tokens.clone());
    }
    [code("::std::format!"), group(Delimiter::Parenthesis, inside.into_iter().collect()).into()].into_iter().collect()
}

impl Call {
    fn value(&self, hole: &Hole) -> TokenStream {
        let positional = hole.name.parse::<usize>().ok();
        let arg = match positional {
            Some(i) => self.args.iter().filter(|a| a.name.is_none()).nth(i),
            None => self.args.iter().find(|a| a.name.as_deref() == Some(&hole.name)),
        };
        let name = if positional.is_some() { "" } else { hole.name.as_str() };
        let spec = if hole.spec.is_empty() { String::new() } else { format!(":{}", hole.spec) };
        let mut text = Literal::string(&format!("{{{name}{spec}}}"));
        text.set_span(self.en.span());
        format_call(text, arg.as_slice())
    }

    fn formatted(&self) -> TokenStream {
        let all: Vec<&Arg> = self.args.iter().collect();
        let mut values: Vec<TokenStream> = Vec::new();
        for hole in holes(&unescape(&self.en.to_string())) {
            let pair = [TokenTree::from(Literal::string(&hole.name)).into(), TokenStream::from(punct(',')), self.value(&hole)];
            values.push(group(Delimiter::Parenthesis, pair.into_iter().collect()).into());
            values.push(punct(',').into());
        }
        let en: TokenStream = TokenTree::from(self.en.clone()).into();
        block([
            code("if crate::i18n::french()"),
            block([format_call(self.fr.clone(), &all)]),
            code("else if let ::std::option::Option::Some(__ludex_text) = crate::i18n::find"),
            group(Delimiter::Parenthesis, en).into(),
            block([code("__ludex_text.render"), group(Delimiter::Parenthesis, [punct('&'), group(Delimiter::Bracket, values.into_iter().collect())].into_iter().collect()).into()]),
            code("else"),
            block([format_call(self.en.clone(), &all)]),
        ])
    }

    fn fixed(&self) -> TokenStream {
        let en: TokenStream = TokenTree::from(self.en.clone()).into();
        block([
            code("if crate::i18n::french()"),
            block([TokenTree::from(self.fr.clone()).into()]),
            code("else"),
            block([code("crate::i18n::fixed"), group(Delimiter::Parenthesis, en).into()]),
        ])
    }
}
