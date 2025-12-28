$(document).ready(function () {
    function update() {
        chrome.devtools.inspectedWindow.eval(
            "(" + page_getDataAndEventsTree.toString() + ")()",
            function (result, isException) {
                if (isException) {
                    $('#treeRoot').html('<div class="no-content">Error: ' + JSON.stringify(isException) + '</div>');
                } else if (!result) {
                    $('#treeRoot').html('<div class="no-content">No element selected or jQuery not found.</div>');
                } else if (result.error) {
                    $('#treeRoot').html('<div class="no-content">' + result.error + '</div>');
                } else {
                    renderTree(result);
                }
            }
        );
    }

    // Update on selection change or script trigger
    update();

    // Context: Inspected Page
    function page_getDataAndEventsTree() {
        try {
            // Support both $ and jQuery globals
            var $ = window.jQuery || window.$;
            if (!$) return { error: "jQuery not found on this page" };

            var ver = $.fn.jquery.split('.');
            var major = parseInt(ver[0]);
            var minor = parseInt(ver[1]);

            // is_internal_data_ready: From jQuery 1.8+, internal events are in $._data
            var use_internal_api = (major > 1) || (major === 1 && minor >= 8);

            function getHandlers(obj, elem, delegator) {
                var res = [];
                if (!obj || !obj.length) return res;

                for (var i = 0; i < obj.length; i++) {
                    var h = obj[i];
                    // Check matches: null selector means direct event, otherwise it's delegated
                    if (elem === undefined || !h.selector || $(elem).is(h.selector)) {
                        res.push({
                            type: delegator ? (delegator.nodeType === 9 ? 'live' : 'delegate') : 'regular',
                            code: (h.origHandler || h.handler).toString(),
                            selector: h.selector,
                            namespace: h.namespace,
                            // In jQuery 3+, delegator info might be handled differently, we track the element
                            delegator: delegator ? (delegator.tagName + (delegator.id ? "#" + delegator.id : "")) : null
                        });
                    }
                }
                return res;
            }

            function getElementInfo(el) {
                if (!el || el.nodeType !== 1) return null;

                var $el = $(el);

                // 1. Get Events (Direct & Delegated)
                var internalData = use_internal_api ? $._data(el, "events") : $.data(el, "events");
                var eventsData = internalData || {};
                var simplifiedEvents = {};

                // Direct handlers on this element
                for (var type in eventsData) {
                    if (type === 'handle') continue;
                    var handlers = getHandlers(eventsData[type], el);
                    if (handlers.length > 0) {
                        simplifiedEvents[type] = handlers;
                    }
                }

                // Ancestor handlers (Delegation/Live)
                var currentParent = el.parentNode;
                while (currentParent) {
                    var pData = use_internal_api ? $._data(currentParent, "events") : $.data(currentParent, "events");
                    var pEvents = pData || {};

                    for (var type in pEvents) {
                        if (type === 'handle') continue;
                        var delegated = getHandlers(pEvents[type], el, currentParent);
                        if (delegated.length > 0) {
                            simplifiedEvents[type] = (simplifiedEvents[type] || []).concat(delegated);
                        }
                    }
                    // Stop at document node
                    currentParent = (currentParent.nodeType === 9) ? null : currentParent.parentNode;
                }

                // 2. Get Data (jQuery Data Cache)
                var pureData = {};
                // In jQuery 3, $.data(el) returns the full object
                var allData = $.data(el) || {};
                for (var key in allData) {
                    // Filter out internal jQuery junk
                    if (key !== 'events' && key !== 'handle' && key.indexOf('_') !== 0 && key.indexOf('jQuery') !== 0) {
                        pureData[key] = allData[key];
                    }
                }

                // 3. HTML5 Data Attributes (jQuery 3 syncs these better, but we check manually too)
                if (el.attributes) {
                    for (var i = 0; i < el.attributes.length; i++) {
                        var attr = el.attributes[i];
                        if (attr.name.indexOf("data-") === 0) {
                            var camelKey = attr.name.substring(5).replace(/-([a-z])/g, function (g) { return g[1].toUpperCase(); });
                            if (pureData[camelKey] === undefined) {
                                pureData[camelKey] = attr.value;
                            }
                        }
                    }
                }

                // 4. Recursive Children
                var children = [];
                for (var i = 0; i < el.children.length; i++) {
                    var childInfo = getElementInfo(el.children[i]);
                    if (childInfo) children.push(childInfo);
                }

                return {
                    tagName: el.tagName.toLowerCase(),
                    id: el.id,
                    className: el.className,
                    data: pureData,
                    events: simplifiedEvents,
                    children: children,
                    hasData: Object.keys(pureData).length > 0,
                    hasEvents: Object.keys(simplifiedEvents).length > 0
                };
            }

            if (!$0) return { error: "No element selected" };
            var result = getElementInfo($0);
            result.jqueryVersion = $.fn.jquery;
            return result;

        } catch (e) {
            return { error: "Inspector Error: " + e.toString() };
        }
    }

    function renderTree(rootData) {
        var verLabel = rootData.jqueryVersion ? ' (jQuery ' + rootData.jqueryVersion + ')' : '';
        $('#selectedElement').text(rootData.tagName + (rootData.id ? '#' + rootData.id : '') + verLabel);

        var totalElements = 0, elementsWithData = 0, elementsWithEvents = 0;
        function countStats(node) {
            totalElements++;
            if (node.hasData) elementsWithData++;
            if (node.hasEvents) elementsWithEvents++;
            node.children.forEach(countStats);
        }
        countStats(rootData);
        $('#stats').text(totalElements + ' elements (' + elementsWithData + ' w/ data, ' + elementsWithEvents + ' w/ events)');
        $('#treeRoot').empty().append(createNodeHtml(rootData, true));
    }

    function createNodeHtml(node, isRoot) {
        var $node = $('<div class="tree-node"></div>');
        var $label = $('<div class="tree-label"></div>');

        if (node.hasData && node.hasEvents) $label.addClass('has-both');
        else if (node.hasData) $label.addClass('has-data');
        else if (node.hasEvents) $label.addClass('has-events');

        var labelHtml = '<span class="element-tag">&lt;' + node.tagName + '</span>';
        if (node.id) labelHtml += ' <span style="color: #d19469">id</span>="<span style="color: #2f9c0a">' + node.id + '</span>"';
        if (node.className) labelHtml += ' <span style="color: #d19469">class</span>="<span style="color: #2f9c0a">' + node.className + '</span>"';
        labelHtml += '<span class="element-tag">&gt;</span>';
        $label.html(labelHtml);

        if (node.children.length > 0) {
            var $toggle = $('<span class="tree-toggle expanded"></span>');
            $node.append($toggle);
            $toggle.on('click', function (e) {
                e.stopPropagation();
                $(this).toggleClass('expanded');
                $childrenContainer.toggle();
            });
        }

        $node.append($label);
        var $details = $('<div class="section"></div>');

        if (node.hasEvents) {
            $details.append('<div class="section-header events">Events</div>');
            for (var type in node.events) {
                node.events[type].forEach(function (h) {
                    var $eventProp = $('<div class="property event"></div>');
                    var info = '<span class="event-type">' + type + '</span> <span class="event-info">[' + h.type + ']</span>';
                    if (h.selector) info += ' <span class="event-info">via ' + h.selector + '</span>';
                    if (h.delegator) info += ' <span class="event-info">on ' + h.delegator + '</span>';
                    $eventProp.append(info + '<div class="event-code">' + h.code + '</div>');
                    $details.append($eventProp);
                });
            }
        }

        if (node.hasData) {
            $details.append('<div class="section-header data">Data</div>');
            for (var key in node.data) {
                var val = node.data[key];
                var display = (typeof val === 'object') ? JSON.stringify(val) : val;
                $details.append('<div class="property data"><span class="property-name">' + key + '</span>: <span class="property-value">' + display + '</span></div>');
            }
        }

        $node.append($details);
        $label.on('click', function () {
            $('.tree-label').removeClass('selected');
            $(this).addClass('selected');
            $('.section').removeClass('visible');
            $details.addClass('visible');
        });

        if (node.children.length > 0) {
            var $childrenContainer = $('<div class="tree-children"></div>');
            node.children.forEach(function (child) { $childrenContainer.append(createNodeHtml(child, false)); });
            $node.append($childrenContainer);
        }
        return $node;
    }
});
