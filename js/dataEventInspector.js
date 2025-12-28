$(function () {
    var currentData = null;
    var allEventTypes = new Set();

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
                    currentData = result;
                    updateEventDropdown(result.allEvents || []);
                    renderTree(result);
                }
            }
        );
    }

    function updateEventDropdown(eventTypes) {
        var $select = $('#filterEvent');
        var currentVal = $select.val();

        // Only update if the set of events has changed to avoid flickering
        var newTypes = eventTypes.sort().join(',');
        if ($select.data('types') === newTypes) return;
        $select.data('types', newTypes);

        $select.find('option:not([value=""])').remove();
        eventTypes.sort().forEach(function (type) {
            $select.append($('<option></option>').val(type).text(type));
        });

        if (eventTypes.indexOf(currentVal) !== -1) {
            $select.val(currentVal);
        }
    }

    $('#filterData, #filterEvent').on('change', function () {
        if (currentData) renderTree(currentData);
    });

    // Update on selection change
    update();

    // Context: Inspected Page
    function page_getDataAndEventsTree() {
        try {
            var $ = window.jQuery || window.$;
            if (!$) return { error: "jQuery not found on this page" };

            var ver = $.fn.jquery.split('.');
            var major = parseInt(ver[0]);
            var minor = parseInt(ver[1]);
            var use_internal_api = (major > 1) || (major === 1 && minor >= 8);

            var allEventsFound = new Set();

            function getHandlers(obj, elem, delegator) {
                var res = [];
                if (!obj || !obj.length) return res;

                for (var i = 0; i < obj.length; i++) {
                    var h = obj[i];
                    if (elem === undefined || !h.selector || $(elem).is(h.selector)) {
                        res.push({
                            type: delegator ? (delegator.nodeType === 9 ? 'live' : 'delegate') : 'regular',
                            code: (h.origHandler || h.handler).toString(),
                            selector: h.selector,
                            namespace: h.namespace,
                            delegator: delegator ? (delegator.tagName + (delegator.id ? "#" + delegator.id : "")) : null
                        });
                    }
                }
                return res;
            }

            function getElementInfo(el) {
                if (!el || el.nodeType !== 1) return null;

                var $el = $(el);
                var internalData = use_internal_api ? $._data(el, "events") : $.data(el, "events");
                var eventsData = internalData || {};
                var simplifiedEvents = {};

                for (var type in eventsData) {
                    if (type === 'handle') continue;
                    var handlers = getHandlers(eventsData[type], el);
                    if (handlers.length > 0) {
                        simplifiedEvents[type] = handlers;
                        allEventsFound.add(type);
                    }
                }

                var currentParent = el.parentNode;
                while (currentParent) {
                    var pData = use_internal_api ? $._data(currentParent, "events") : $.data(currentParent, "events");
                    var pEvents = pData || {};

                    for (var type in pEvents) {
                        if (type === 'handle') continue;
                        var delegated = getHandlers(pEvents[type], el, currentParent);
                        if (delegated.length > 0) {
                            simplifiedEvents[type] = (simplifiedEvents[type] || []).concat(delegated);
                            allEventsFound.add(type);
                        }
                    }
                    currentParent = (currentParent.nodeType === 9) ? null : currentParent.parentNode;
                }

                var pureData = {};
                var allData = $.data(el) || {};
                for (var key in allData) {
                    if (key !== 'events' && key !== 'handle' && key.indexOf('_') !== 0 && key.indexOf('jQuery') !== 0) {
                        pureData[key] = allData[key];
                    }
                }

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
            result.allEvents = Array.from(allEventsFound);
            return result;

        } catch (e) {
            return { error: "Inspector Error: " + e.toString() };
        }
    }

    function renderTree(rootData) {
        var verLabel = rootData.jqueryVersion ? ' (jQuery ' + rootData.jqueryVersion + ')' : '';
        $('#selectedElement').text(rootData.tagName + (rootData.id ? '#' + rootData.id : '') + verLabel);

        var filterData = $('#filterData').is(':checked');
        var filterEvent = $('#filterEvent').val();

        // Recursively check if a node or any of its descendants match the filter
        function checkVisibility(node) {
            var matchesData = !filterData || node.hasData;
            var matchesEvent = !filterEvent || (node.events && node.events[filterEvent]);
            var selfMatches = matchesData && matchesEvent;

            var anyChildMatches = false;
            node.children.forEach(function (child) {
                if (checkVisibility(child)) anyChildMatches = true;
            });

            node._isVisible = selfMatches || anyChildMatches;
            node._selfMatches = selfMatches;
            return node._isVisible;
        }

        checkVisibility(rootData);

        var totalElements = 0, elementsWithData = 0, elementsWithEvents = 0;
        function countStats(node) {
            totalElements++;
            if (node.hasData) elementsWithData++;
            if (node.hasEvents) elementsWithEvents++;
            node.children.forEach(countStats);
        }
        countStats(rootData);
        $('#stats').text(totalElements + ' elements (' + elementsWithData + ' w/ data, ' + elementsWithEvents + ' w/ events)');

        $('#treeRoot').empty();
        if (rootData._isVisible) {
            $('#treeRoot').append(createNodeHtml(rootData, true));
        } else {
            $('#treeRoot').append('<div class="no-content">No elements match the current filters.</div>');
        }
    }

    function createNodeHtml(node, isRoot) {
        var $node = $('<div class="tree-node"></div>');
        var $label = $('<div class="tree-label"></div>');

        if (!node._selfMatches) {
            $label.css('opacity', '0.5');
            $label.attr('title', 'This element doesn\'t match the filter but its children do.');
        }

        if (node.hasData && node.hasEvents) $label.addClass('has-both');
        else if (node.hasData) $label.addClass('has-data');
        else if (node.hasEvents) $label.addClass('has-events');

        var labelHtml = '<span class="element-tag">&lt;' + node.tagName + '</span>';
        if (node.id) labelHtml += ' <span style="color: #d19469">id</span>="<span style="color: #2f9c0a">' + node.id + '</span>"';
        if (node.className) labelHtml += ' <span style="color: #d19469">class</span>="<span style="color: #2f9c0a">' + node.className + '</span>"';
        labelHtml += '<span class="element-tag">&gt;</span>';
        $label.html(labelHtml);

        var visibleChildren = node.children.filter(function (c) { return c._isVisible; });

        if (visibleChildren.length > 0) {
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

        if (visibleChildren.length > 0) {
            var $childrenContainer = $('<div class="tree-children"></div>');
            visibleChildren.forEach(function (child) { $childrenContainer.append(createNodeHtml(child, false)); });
            $node.append($childrenContainer);
        }
        return $node;
    }
});
