var _ = {
	inspector: {
		inspectDelegator: function (delegatorIndex) {
			//inspect the delegator in the window by the window.jqueryDebugger[delegatorIndex] element.
			chrome.devtools.inspectedWindow.eval(
				"jQuery('jQueryEventsClones').remove();jQuery('<jQueryEventsClones></jQueryEventsClones>').appendTo('body');var tmp = jQuery(window.jqueryDebugger[" + delegatorIndex + "]).filter(':visible').each(function(){var offset = jQuery(this).offset();jQuery('<jQueryEventsClone></jQueryEventsClone>').css({width:jQuery(this).outerWidth(),height:jQuery(this).outerHeight(),top:offset.top-3,left:offset.left-3,position:'absolute',zIndex:99999999999999999,opacity:0.3,background:'red',border:'3px dashed white'}).appendTo('body jQueryEventsClones');});",
				function (result, isException) {
				}
			);
		},
		clearInspectedDelegator: function () {
			chrome.devtools.inspectedWindow.eval(
				"jQuery('jQueryEventsClones').remove();"
			);
		},
		inspectSelectorInDelegator: function (delegatorIndex, selector) {
			if (delegatorIndex == -1)
				return;
			//inspect the delegator in the window by the window.jqueryDebugger[delegatorIndex] element.
			chrome.devtools.inspectedWindow.eval(
				"jQuery('jQueryEventsClones').remove();jQuery('<jQueryEventsClones></jQueryEventsClones>').appendTo('body');var tmp = jQuery(window.jqueryDebugger[" + delegatorIndex + "]).find('" + selector + "').filter(':visible').each(function(){var offset = jQuery(this).offset();jQuery('<jQueryEventsClone></jQueryEventsClone>').css({width:jQuery(this).outerWidth(),height:jQuery(this).outerHeight(),top:offset.top-3,left:offset.left-3,position:'absolute',zIndex:99999999999999999,opacity:0.3,background:'red',border:'3px dashed white'}).appendTo('body jQueryEventsClones');});",
				function (result, isException) {
				}
			);
		},
		triggerEvent: function (type) {
			chrome.devtools.inspectedWindow.eval(
				"jQuery($0).trigger('" + type + "');",
				function (result, isException) {
				}
			);
		}
	}
};

Array.prototype.retPush = function (x) {
	this.push(x);
	return this;
}
