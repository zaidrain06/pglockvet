package lexer

import (
	"regexp"
	"strings"
	"unicode"
)

// Statement represents a single top-level SQL statement extracted from a migration file.
type Statement struct {
	Raw          string
	Normalized   string
	Tokens       []string
	StartLine    int
	EndLine      int
	IgnoredRules map[string]bool
}

var ignoreDirectiveRe = regexp.MustCompile(`(?i)pglockvet-ignore\s*:\s*([a-z0-9_,\s*]+)`)

// SplitStatements splits a PostgreSQL script into individual top-level statements while
// preserving nested block comments (/* /* ... */ */), single/double-quoted literals,
// dollar-quoted function bodies ($$...$$, $tag$...$tag$), and inline ignore directives.
func SplitStatements(src string) []Statement {
	var stmts []Statement
	n := len(src)
	line := 1

	var rawBuf strings.Builder
	var normBuf strings.Builder
	var tokens []string
	var curTok strings.Builder
	stmtStartLine := 0
	pendingIgnores := make(map[string]bool)
	stmtIgnores := make(map[string]bool)

	flushTok := func() {
		if curTok.Len() > 0 {
			tok := curTok.String()
			tokens = append(tokens, tok)
			if normBuf.Len() > 0 {
				normBuf.WriteByte(' ')
			}
			normBuf.WriteString(strings.ToUpper(tok))
			curTok.Reset()
		}
	}

	markStart := func() {
		if stmtStartLine == 0 {
			stmtStartLine = line
			for k := range pendingIgnores {
				stmtIgnores[k] = true
			}
			pendingIgnores = make(map[string]bool)
		}
	}

	parseIgnoreComment := func(comment string) {
		m := ignoreDirectiveRe.FindStringSubmatch(comment)
		if len(m) < 2 {
			return
		}
		for _, part := range strings.Split(m[1], ",") {
			rule := strings.ToUpper(strings.TrimSpace(part))
			if rule == "" {
				continue
			}
			if stmtStartLine == 0 {
				pendingIgnores[rule] = true
			} else {
				stmtIgnores[rule] = true
			}
		}
	}

	emitStmt := func() {
		flushTok()
		raw := strings.TrimSpace(rawBuf.String())
		norm := strings.TrimSpace(normBuf.String())
		if raw != "" && len(tokens) > 0 {
			cpTokens := make([]string, len(tokens))
			copy(cpTokens, tokens)
			cpIgnores := make(map[string]bool, len(stmtIgnores))
			for k, v := range stmtIgnores {
				cpIgnores[k] = v
			}
			stmts = append(stmts, Statement{
				Raw:          raw,
				Normalized:   norm,
				Tokens:       cpTokens,
				StartLine:    stmtStartLine,
				EndLine:      line,
				IgnoredRules: cpIgnores,
			})
		}
		rawBuf.Reset()
		normBuf.Reset()
		tokens = tokens[:0]
		stmtStartLine = 0
		stmtIgnores = make(map[string]bool)
	}

	i := 0
	for i < n {
		ch := src[i]

		if ch == '-' && i+1 < n && src[i+1] == '-' {
			flushTok()
			start := i
			for i < n && src[i] != '\n' {
				i++
			}
			parseIgnoreComment(src[start:i])
			continue
		}

		if ch == '/' && i+1 < n && src[i+1] == '*' {
			flushTok()
			start := i
			depth := 1
			i += 2
			for i < n && depth > 0 {
				if src[i] == '\n' {
					line++
				}
				if src[i] == '/' && i+1 < n && src[i+1] == '*' {
					depth++
					i += 2
					continue
				}
				if src[i] == '*' && i+1 < n && src[i+1] == '/' {
					depth--
					i += 2
					continue
				}
				i++
			}
			parseIgnoreComment(src[start:i])
			continue
		}

		if ch == '\'' {
			markStart()
			flushTok()
			start := i
			i++
			for i < n {
				if src[i] == '\n' {
					line++
				}
				if src[i] == '\'' {
					if i+1 < n && src[i+1] == '\'' {
						i += 2
						continue
					}
					i++
					break
				}
				i++
			}
			lit := src[start:i]
			rawBuf.WriteString(lit)
			tokens = append(tokens, lit)
			if normBuf.Len() > 0 {
				normBuf.WriteByte(' ')
			}
			normBuf.WriteString(lit)
			continue
		}

		if ch == '"' {
			markStart()
			flushTok()
			start := i
			i++
			for i < n {
				if src[i] == '\n' {
					line++
				}
				if src[i] == '"' {
					if i+1 < n && src[i+1] == '"' {
						i += 2
						continue
					}
					i++
					break
				}
				i++
			}
			ident := src[start:i]
			rawBuf.WriteString(ident)
			tokens = append(tokens, ident)
			if normBuf.Len() > 0 {
				normBuf.WriteByte(' ')
			}
			normBuf.WriteString(ident)
			continue
		}

		if ch == '$' {
			if tag, ok := matchDollarTag(src[i:]); ok {
				markStart()
				flushTok()
				start := i
				i += len(tag)
				endIdx := strings.Index(src[i:], tag)
				if endIdx >= 0 {
					body := src[i : i+endIdx]
					line += strings.Count(body, "\n")
					i += endIdx + len(tag)
				} else {
					line += strings.Count(src[i:], "\n")
					i = n
				}
				lit := src[start:i]
				rawBuf.WriteString(lit)
				tokens = append(tokens, "$$BODY$$")
				if normBuf.Len() > 0 {
					normBuf.WriteByte(' ')
				}
				normBuf.WriteString("$$BODY$$")
				continue
			}
		}

		if ch == '\n' {
			flushTok()
			if stmtStartLine != 0 {
				rawBuf.WriteByte('\n')
			}
			line++
			i++
			continue
		}

		if unicode.IsSpace(rune(ch)) {
			flushTok()
			if stmtStartLine != 0 {
				rawBuf.WriteByte(' ')
			}
			i++
			continue
		}

		if ch == ';' {
			emitStmt()
			i++
			continue
		}

		markStart()
		rawBuf.WriteByte(ch)
		if ch == '(' || ch == ')' || ch == ',' || ch == '=' || ch == ':' {
			flushTok()
			if ch == ':' && i+1 < n && src[i+1] == ':' {
				rawBuf.WriteByte(':')
				tokens = append(tokens, "::")
				if normBuf.Len() > 0 {
					normBuf.WriteByte(' ')
				}
				normBuf.WriteString("::")
				i += 2
				continue
			}
			tok := string(ch)
			tokens = append(tokens, tok)
			if normBuf.Len() > 0 {
				normBuf.WriteByte(' ')
			}
			normBuf.WriteString(tok)
			i++
			continue
		}

		curTok.WriteByte(ch)
		i++
	}

	emitStmt()
	return stmts
}

func matchDollarTag(s string) (string, bool) {
	if len(s) < 2 || s[0] != '$' {
		return "", false
	}
	if s[1] == '$' {
		return "$$", true
	}
	if !(unicode.IsLetter(rune(s[1])) || s[1] == '_') {
		return "", false
	}
	for i := 2; i < len(s); i++ {
		c := s[i]
		if c == '$' {
			return s[:i+1], true
		}
		if !(unicode.IsLetter(rune(c)) || unicode.IsDigit(rune(c)) || c == '_') {
			return "", false
		}
	}
	return "", false
}

// CleanIdentifier strips optional schema prefix and double quotes for normalized lookups.
func CleanIdentifier(raw string) (schema string, name string) {
	parts := strings.SplitN(raw, ".", 2)
	clean := func(p string) string {
		p = strings.TrimSpace(p)
		if len(p) >= 2 && p[0] == '"' && p[len(p)-1] == '"' {
			return strings.ReplaceAll(p[1:len(p)-1], `""`, `"`)
		}
		return strings.ToLower(p)
	}
	if len(parts) == 2 {
		return clean(parts[0]), clean(parts[1])
	}
	return "public", clean(parts[0])
}
