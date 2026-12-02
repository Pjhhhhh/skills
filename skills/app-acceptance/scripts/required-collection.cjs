'use strict';
/** 断言 Playwright Locator 集合非空且逐项可见后顺序执行 checkItem(element, index)，返回检查项数。 */
async function forEachRequired(locator, label, checkItem = () => {}) {
    if (typeof checkItem !== 'function') throw new TypeError(`checkItem须为函数：${label}`);
    const count = await locator.count();
    if (count === 0) throw new Error(`必要对象集合为空：${label}`);
    for (let index = 0; index < count; index += 1) {
        const element = locator.nth(index);
        if (!await element.isVisible()) throw new Error(`必要对象不可见：${label}[${index}]`);
        await checkItem(element, index);
    }
    return count;
}

module.exports = { forEachRequired };
