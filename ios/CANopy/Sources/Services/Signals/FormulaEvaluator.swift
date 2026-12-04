import Foundation

enum FormulaEvaluator {
    static func evaluate(_ formula: String, bytes: [Int]) -> Double? {
        let tokens = tokenize(formula, bytes: bytes)
        guard !tokens.isEmpty else { return nil }
        var index = 0
        guard let value = parseExpression(tokens, index: &index), index == tokens.count else {
            return nil
        }
        return value.isFinite ? value : nil
    }

    private enum Token {
        case number(Double)
        case op(Character)
        case lparen
        case rparen
    }

    private static func tokenize(_ input: String, bytes: [Int]) -> [Token] {
        var result: [Token] = []
        let chars = Array(input.replacingOccurrences(of: " ", with: ""))
        var i = 0
        while i < chars.count {
            let ch = chars[i]
            if ch.isNumber || ch == "." {
                var numStr = ""
                while i < chars.count && (chars[i].isNumber || chars[i] == ".") {
                    numStr.append(chars[i])
                    i += 1
                }
                if let val = Double(numStr) { result.append(.number(val)) }
                continue
            }
            if ch.isLetter {
                let upper = Character(ch.uppercased())
                if let ascii = upper.asciiValue, ascii >= 65 && ascii <= 90 {
                    let byteIdx = Int(ascii - 65)
                    let val = byteIdx < bytes.count ? Double(bytes[byteIdx]) : 0.0
                    result.append(.number(val))
                }
            } else if ch == "(" {
                result.append(.lparen)
            } else if ch == ")" {
                result.append(.rparen)
            } else if "+-*/".contains(ch) {
                result.append(.op(ch))
            }
            i += 1
        }
        return result
    }

    private static func parseExpression(_ tokens: [Token], index: inout Int) -> Double? {
        guard var lhs = parseTerm(tokens, index: &index) else { return nil }
        while index < tokens.count, case .op(let op) = tokens[index], op == "+" || op == "-" {
            index += 1
            guard let rhs = parseTerm(tokens, index: &index) else { return nil }
            lhs = op == "+" ? lhs + rhs : lhs - rhs
        }
        return lhs
    }

    private static func parseTerm(_ tokens: [Token], index: inout Int) -> Double? {
        guard var lhs = parseFactor(tokens, index: &index) else { return nil }
        while index < tokens.count, case .op(let op) = tokens[index], op == "*" || op == "/" {
            index += 1
            guard let rhs = parseFactor(tokens, index: &index) else { return nil }
            if op == "/" {
                guard rhs != 0 else { return nil }
                lhs /= rhs
            } else {
                lhs *= rhs
            }
        }
        return lhs
    }

    private static func parseFactor(_ tokens: [Token], index: inout Int) -> Double? {
        guard index < tokens.count else { return nil }
        switch tokens[index] {
        case .op("-"):
            index += 1
            return parseFactor(tokens, index: &index).map { -$0 }
        case .op("+"):
            index += 1
            return parseFactor(tokens, index: &index)
        case .number(let val):
            index += 1
            return val
        case .lparen:
            index += 1
            guard let val = parseExpression(tokens, index: &index),
                  index < tokens.count,
                  case .rparen = tokens[index] else { return nil }
            index += 1
            return val
        default:
            return nil
        }
    }
}
