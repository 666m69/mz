export const feedbackPath='/explore/feedback';
export const targets={
 'tool:quote':'صانع عروض الأسعار','tool:recipe':'حاسبة تكلفة الوصفات','tool:clients':'متابعة العملاء والمشاريع','tool:property':'صانع إعلانات العقار','tool:images':'مجهّز صور المنتجات','tool:menu':'صانع المنيو','tool:hydroponics':'الزراعة المائية','tool:opportunities':'الفرص','tool:teacher':'أدوات المعلم','game:code':'لعبة الكود','game:caravan':'القافلة','game:baad-marib':'بعد مأرب','app:coreresto':'CoreResto'
};
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function feedbackLink(target){return feedbackPath+'?item='+encodeURIComponent(target);}

export function isFeedbackItem(item) {
  return typeof item === 'string' && (Object.hasOwn(targets, item) ||
    (item.startsWith('project:') && uuid.test(item.slice(8))));
}

export function accountForFeedback(item) {
  return '/explore/developers/account?item=' + encodeURIComponent(item);
}
