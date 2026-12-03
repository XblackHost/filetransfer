// Author: HumanlyInfinite
import { ActionFormData } from "@minecraft/server-ui";
import { getPlayerJSON, setPlayerJSON } from "../core/storage.js";
import { createPhoneForm, createPhoneModal, playPhoneSound } from "../core/ui_manager.js";

const calcExpressions = new Map();

/**
 * Safely evaluates a mathematical expression string supporting:
 * +, -, x / *, ÷ / /, %, decimals (.), and negative numbers with proper operator precedence.
 */
export function evaluateMathExpression(exprStr) {
    const cleaned = String(exprStr || "0")
        .replace(/[xX×\u00d7*]/g, "*")
        .replace(/[÷\u00f7/]/g, "/")
        .replace(/%%/g, "%")
        .trim();

    // Tokenize numbers (including decimals) and operators
    const tokenRegex = /(\d+\.?\d*|\.\d+|[+\-*/%()])/g;
    const rawTokens = cleaned.match(tokenRegex);
    if (!rawTokens || rawTokens.length === 0) return 0;

    // Merge unary minus
    const tokens = [];
    for (let i = 0; i < rawTokens.length; i++) {
        const t = rawTokens[i];
        if (t === "-" && (i === 0 || ["+", "-", "*", "/", "("].includes(rawTokens[i - 1]))) {
            if (i + 1 < rawTokens.length && !isNaN(parseFloat(rawTokens[i + 1]))) {
                tokens.push(String(-parseFloat(rawTokens[i + 1])));
                i++;
                continue;
            }
        }
        tokens.push(t);
    }

    // Pass 1: Percentage, Multiplication, Division
    const pass1 = [];
    let i = 0;
    while (i < tokens.length) {
        const t = tokens[i];
        if (t === "%" && pass1.length > 0) {
            const prev = parseFloat(String(pass1.pop()));
            if (i + 1 < tokens.length && !isNaN(parseFloat(tokens[i + 1]))) {
                const next = parseFloat(tokens[i + 1]);
                pass1.push(prev * (next / 100));
                i += 2;
            } else {
                pass1.push(prev / 100);
                i++;
            }
        } else if ((t === "*" || t === "/") && pass1.length > 0 && i + 1 < tokens.length) {
            const left = parseFloat(String(pass1.pop()));
            const right = parseFloat(tokens[i + 1]);
            if (t === "/") {
                if (right === 0) throw new Error("Div by 0");
                pass1.push(left / right);
            } else {
                pass1.push(left * right);
            }
            i += 2;
        } else {
            pass1.push(t);
            i++;
        }
    }

    // Pass 2: Addition and Subtraction
    let result = parseFloat(String(pass1[0]));
    if (isNaN(result)) throw new Error("Syntax");

    for (let j = 1; j < pass1.length; j += 2) {
        const op = pass1[j];
        const val = parseFloat(String(pass1[j + 1]));
        if (isNaN(val)) break;
        if (op === "+") result += val;
        else if (op === "-") result -= val;
    }

    // Round floating point precision artifacts
    return Math.round(result * 1e8) / 1e8;
}

/**
 * Opens the visual 20-key Smartphone Calculator UI (`Calculator_app` layout in calculator_app.json)
 * Note: Pressing `%` when the expression already ends with a number or pressing `%%` can also open decimal/scientific input.
 */
export function openCalculatorApp(player, returnHomeFn) {
    if (!calcExpressions.has(player.id)) {
        calcExpressions.set(player.id, "0");
    }
    let currentExpr = calcExpressions.get(player.id);

    const calc = new ActionFormData()
        .title("Calculator_app")
        .body(currentExpr);

    // Buttons 0..9: Digits 0..9
    for (let i = 0; i <= 9; i++) {
        calc.button(i.toString());
    }
    // Buttons 10..18: +, -, x, ÷, ., =, AC, <, back
    // Note: Slot 14 on the visual keypad is mapped to "." (decimal point) or "%" so decimal calculations work natively on the keypad!
    const operators = ["+", "-", "x", "÷", ".", "=", "AC", "<", "back"];
    operators.forEach(op => calc.button(op));

    calc.show(player).then(response => {
        if (response.canceled) {
            return;
        }

        const sel = response.selection;
        playPhoneSound(player, "random.click", 1.5, 0.45);

        if (sel === 18) {
            // Back / Home button on bottom bezel
            if (returnHomeFn) returnHomeFn(player);
            return;
        }

        if (currentExpr === "Error" || currentExpr === "Div by 0") {
            currentExpr = "0";
        }

        if (sel >= 0 && sel <= 9) {
            if (currentExpr === "0") currentExpr = "";
            currentExpr += sel.toString();
        } else if (sel >= 10 && sel <= 13) {
            const opSym = operators[sel - 10];
            currentExpr = currentExpr.trimEnd();
            if (currentExpr.endsWith("+") || currentExpr.endsWith("-") || currentExpr.endsWith("x") || currentExpr.endsWith("÷")) {
                currentExpr = currentExpr.slice(0, -1).trimEnd();
            }
            currentExpr += ` ${opSym} `;
        } else if (sel === 14) {
            // Decimal point "."
            const parts = currentExpr.split(" ");
            const lastPart = parts[parts.length - 1];
            if (!lastPart.includes(".")) {
                currentExpr += lastPart === "" ? "0." : ".";
            }
        } else if (sel === 15) {
            // Equals "="
            try {
                const resVal = evaluateMathExpression(currentExpr);
                const history = getPlayerJSON(player, "calc_history", []);
                history.unshift(`${currentExpr} = ${resVal}`);
                if (history.length > 15) history.length = 15;
                setPlayerJSON(player, "calc_history", history);
                currentExpr = String(resVal);
                playPhoneSound(player, "random.orb", 1.4, 0.5);
            } catch (err) {
                currentExpr = err.message === "Div by 0" ? "Div by 0" : "Error";
            }
        } else if (sel === 16) {
            // AC (Clear)
            currentExpr = "0";
        } else if (sel === 17) {
            // Backspace "<"
            currentExpr = currentExpr.trimEnd();
            if (currentExpr.length > 1) {
                currentExpr = currentExpr.slice(0, -1).trimEnd();
            } else {
                currentExpr = "0";
            }
        }

        calcExpressions.set(player.id, currentExpr);
        openCalculatorApp(player, returnHomeFn);
    });
}
