$(function () {
    var currentData = null;

    // Load persisted filters
    $('#filterData').prop('checked', localStorage.getItem('jq_debug_filterData') === 'true');

    function update() {
        $('#stats').html('<span class="loading-spinner"></span> Loading data...');
        chrome.devtools.inspectedWindow.eval(
            "(" + page_getDataAndEventsTree.toString() + ")()",
            function (resultStr, isException) {
                if (isException) {
                    $('#treeRoot').html('<div class="no-content">Error: ' + JSON.stringify(isException) + '</div>');
                    $('#stats').text('Error loading data.');
                    return;
                }

                try {
                    var result = typeof resultStr === 'string' ? JSON.parse(resultStr) : resultStr;
                    if (!result) {
                        $('#treeRoot').html('<div class="no-content">No element selected or jQuery not found.</div>');
                        $('#stats').text('No selection or jQuery.');
                    } else if (result.error) {
                        $('#treeRoot').html('<div class="no-content">' + result.error + '</div>');
                        $('#stats').text(result.error);
                    } else {
                        currentData = result;
                        updateEventDropdown(result.allEvents || []);
                        renderTree(result);
                    }
                } catch (e) {
                    $('#treeRoot').html('<div class="no-content">JSON Parse Error: ' + e.message + '</div>');
                    $('#stats').text('Parse Error.');
                }
            }
        );
    }

    function updateEventDropdown(eventTypes) {
        var $select = $('#filterEvent');
        var currentVal = $select.val() || localStorage.getItem('jq_debug_filterEvent') || "";

        // Only update if the set of events has changed to avoid flickering
        var newTypes = eventTypes.sort().join(',');
        if ($select.data('types') === newTypes) return;
        $select.data('types', newTypes);

        $select.find('option:not([value=""])').remove();
        eventTypes.sort().forEach(function (type) {
            $select.append($('<option></option>').val(type).text(type));
        });

        if (eventTypes.indexOf(currentVal) !== -1 || currentVal === "") {
            $select.val(currentVal);
        }
    }

    var filterTimeout = null;
    function triggerFilter() {
        if (!currentData) return;
        $('#stats').html('<span class="loading-spinner"></span> Filtering...');

        if (filterTimeout) clearTimeout(filterTimeout);
        // Dùng setTimeout để trình duyệt kịp vẽ UI "Filtering..." trước khi chạy logic render nặng
        filterTimeout = setTimeout(function () {
            renderTree(currentData);
        }, 50);
    }

    $('#filterData').on('change', function () {
        localStorage.setItem('jq_debug_filterData', $('#filterData').is(':checked'));
        triggerFilter();
    });
    $('#filterEvent').on('change', function () {
        localStorage.setItem('jq_debug_filterEvent', $('#filterEvent').val());
        triggerFilter();
    });

    var searchTimeout = null;
    $('#treeSearch').on('input', function () {
        $('#stats').html('<span class="loading-spinner"></span> Searching...');
        if (searchTimeout) clearTimeout(searchTimeout);
        searchTimeout = setTimeout(function () {
            if (currentData) renderTree(currentData);
        }, 200); // 200ms debounce cho search để gõ phím mượt hơn
    });

    $('#refreshBtn').on('click', function () { update(); });

    // Update on selection change
    update();

    // Context Menu Logic
    var $menu = $('#contextMenu');
    var currentRefIndex = -1;

    $(document).on('contextmenu', '.tree-label', function (e) {
        e.preventDefault();
        currentRefIndex = $(this).closest('.tree-node').data('ref-index');

        $menu.css({
            top: e.clientY,
            left: e.clientX,
            display: 'block'
        });
    });

    $(document).on('click', function () {
        $menu.hide();
    });

    $menu.on('click', '.menu-item', function () {
        var action = $(this).data('action');
        if (currentRefIndex === -1) return;

        var cmd = "";
        switch (action) {
            case 'reveal':
                cmd = "inspect(window._jquery_debugger_refs[" + currentRefIndex + "])";
                break;
            case 'scroll':
                cmd = "window._jquery_debugger_refs[" + currentRefIndex + "].scrollIntoView({behavior:'smooth', block:'center'})";
                break;
            case 'log':
                cmd = "console.log(window._jquery_debugger_refs[" + currentRefIndex + "])";
                break;
            case 'store':
                cmd = "(function(el){ var i = 1; while(window['temp'+i]) i++; window['temp'+i] = el; console.log('Stored as window.temp' + i, el); })(window._jquery_debugger_refs[" + currentRefIndex + "])";
                break;
        }

        if (cmd) {
            chrome.devtools.inspectedWindow.eval(cmd);
        }
        $menu.hide();
    });

    $(document).on('click', '.jump-to-source', function (e) {
        e.stopPropagation();
        var handlerIndex = $(this).data('handler-index');
        if (handlerIndex !== undefined) {
            chrome.devtools.inspectedWindow.eval("inspect(window._jquery_debugger_handlers[" + handlerIndex + "])");
        }
    });

    $(document).on('click', '.trigger-btn', function (e) {
        e.stopPropagation();
        var refIndex = $(this).closest('.tree-node').data('ref-index');
        var eventType = $(this).data('type');
        if (refIndex !== undefined && eventType) {
            chrome.devtools.inspectedWindow.eval("jQuery(window._jquery_debugger_refs[" + refIndex + "]).trigger('" + eventType + "')");

            var $btn = $(this);
            var originalText = $btn.text();
            $btn.text('Done!').css('background', '#d4edda');
            setTimeout(function () {
                $btn.text(originalText).css('background', '');
            }, 800);
        }
    });

    $(document).on('click', '.inspect-data', function (e) {
        e.stopPropagation();
        var refIndex = $(this).data('ref-index');
        var key = $(this).data('key');
        if (refIndex !== undefined) {
            chrome.devtools.inspectedWindow.eval("console.log('jQuery Data: " + key + "', window._jquery_debugger_data_refs[" + refIndex + "])");
        }
    });

    // Hover Highlight Logic
    $(document).on('mouseenter', '.tree-node', function (e) {
        e.stopPropagation();
        var index = $(this).data('ref-index');
        if (index !== undefined) {
            chrome.devtools.inspectedWindow.eval(
                "(function(index) {" +
                "  var el = window._jquery_debugger_refs[index];" +
                "  if (!el || el.nodeType !== 1) return;" +
                "  var rect = el.getBoundingClientRect();" +
                "  var scrollX = window.pageXOffset || document.documentElement.scrollLeft;" +
                "  var scrollY = window.pageYOffset || document.documentElement.scrollTop;" +
                "  var overlay = document.getElementById('_jq_debugger_highlight');" +
                "  if (!overlay) {" +
                "    overlay = document.createElement('div');" +
                "    overlay.id = '_jq_debugger_highlight';" +
                "    overlay.style.pointerEvents = 'none';" +
                "    overlay.style.position = 'absolute';" +
                "    overlay.style.zIndex = '2147483647';" +
                "    overlay.style.backgroundColor = 'rgba(135, 206, 235, 0.4)';" +
                "    overlay.style.border = '1px solid #007bff';" +
                "    overlay.style.boxSizing = 'border-box';" +
                "    document.body.appendChild(overlay);" +
                "  }" +
                "  overlay.style.left = (rect.left + scrollX) + 'px';" +
                "  overlay.style.top = (rect.top + scrollY) + 'px';" +
                "  overlay.style.width = rect.width + 'px';" +
                "  overlay.style.height = rect.height + 'px';" +
                "  overlay.style.display = 'block';" +
                "})(" + index + ")"
            );
        }
    }).on('mouseleave', '.tree-node', function () {
        chrome.devtools.inspectedWindow.eval(
            "var overlay = document.getElementById('_jq_debugger_highlight'); if(overlay) overlay.style.display = 'none';"
        );
    });

    // Context: Inspected Page
    function page_getDataAndEventsTree() {
        try {
            var $ = window.jQuery || window.$;
            if (!$) return JSON.stringify({ error: "jQuery not found on this page" });

            // Initialize/Clear references on the inspected page
            window._jquery_debugger_refs = [];
            window._jquery_debugger_handlers = [];
            window._jquery_debugger_data_refs = [];

            var ver = $.fn.jquery.split('.');
            var major = parseInt(ver[0]);
            var minor = parseInt(ver[1]);
            var use_internal_api = (major > 1) || (major === 1 && minor >= 8);

            var allEventsFound = new Set();
            var flatNodes = [];
            var MAX_NODES = 1000; // Lower limit for safety

            function getHandlers(obj, elem, delegator) {
                var res = [];
                if (!obj || !obj.length) return res;

                for (var i = 0; i < obj.length; i++) {
                    var h = obj[i];
                    if (elem === undefined || !h.selector || $(elem).is(h.selector)) {
                        var handlerFn = h.origHandler || h.handler;
                        var hIndex = window._jquery_debugger_handlers.length;
                        window._jquery_debugger_handlers.push(handlerFn);

                        var delegatorName = null;
                        if (delegator) {
                            if (delegator.nodeType === 9) delegatorName = "document";
                            else delegatorName = (delegator.tagName || "").toLowerCase() + (delegator.id ? "#" + delegator.id : "");
                        }

                        res.push({
                            type: delegator ? (delegator.nodeType === 9 ? 'live' : 'delegate') : 'regular',
                            code: handlerFn.toString(),
                            handlerIndex: hIndex,
                            selector: h.selector,
                            namespace: h.namespace,
                            delegator: delegatorName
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
                var searchIndexParts = [el.tagName, el.id || '', el.className || ''];
                for (var key in allData) {
                    if (key !== 'events' && key !== 'handle' && key.indexOf('_') !== 0 && key.indexOf('jQuery') !== 0) {
                        var val = allData[key];

                        var dataRefIndex = window._jquery_debugger_data_refs.length;
                        window._jquery_debugger_data_refs.push(val);

                        pureData[key] = {
                            val: val,
                            refIndex: dataRefIndex,
                            isObject: (val !== null && typeof val === 'object' && !(val instanceof HTMLElement || val instanceof Window))
                        };

                        searchIndexParts.push(key);
                        if (val !== null && typeof val === 'object') {
                            for (var subK in val) {
                                searchIndexParts.push(subK); // Thêm key bên trong object vào search index
                                if (typeof val[subK] !== 'object' && val[subK] !== null) {
                                    searchIndexParts.push(String(val[subK]));
                                }
                            }
                        } else if (val !== null) {
                            searchIndexParts.push(String(val));
                        }
                    }
                }

                if (el.attributes) {
                    for (var i = 0; i < el.attributes.length; i++) {
                        var attr = el.attributes[i];
                        if (attr.name.indexOf("data-") === 0) {
                            var camelKey = attr.name.substring(5).replace(/-([a-z])/g, function (g) { return g[1].toUpperCase(); });
                            if (pureData[camelKey] === undefined) {
                                pureData[camelKey] = attr.value;
                                searchIndexParts.push(camelKey);
                                searchIndexParts.push(String(attr.value));
                            }
                        }
                    }
                }

                return {
                    tagName: el.tagName.toLowerCase(),
                    id: el.id,
                    className: el.className,
                    data: pureData,
                    events: simplifiedEvents,
                    hasData: Object.keys(pureData).length > 0,
                    hasEvents: Object.keys(simplifiedEvents).length > 0,
                    searchIndex: searchIndexParts.join(' ').toLowerCase()
                };
            }

            function walk(el, parentId) {
                if (flatNodes.length >= MAX_NODES) return;
                var info = getElementInfo(el);
                if (!info) return;

                // Store reference and save index
                var refIndex = window._jquery_debugger_refs.length;
                window._jquery_debugger_refs.push(el);
                info.refIndex = refIndex;

                var myId = flatNodes.length;
                info.m_id = myId;
                info.m_parentId = parentId;
                flatNodes.push(info);

                for (var i = 0; i < el.children.length; i++) {
                    walk(el.children[i], myId);
                }
            }

            if (!$0) return null;
            walk($0, -1);

            // Safe stringification within the page context
            var finalResult = {
                nodes: flatNodes,
                truncated: flatNodes.length >= MAX_NODES,
                jqueryVersion: $.fn.jquery,
                allEvents: Array.from(allEventsFound)
            };

            var cache = [];
            return JSON.stringify(finalResult, function (key, value) {
                if (typeof value === 'object' && value !== null) {
                    if (value instanceof HTMLElement || value instanceof Window) return "[DOM Element]";
                    if (cache.indexOf(value) !== -1) return "[Circular]";
                    cache.push(value);
                }
                return value;
            });

        } catch (e) {
            return JSON.stringify({ error: "Inspector Error: " + e.toString() });
        }
    }

    function reconstructTree(flatResult) {
        if (!flatResult || !flatResult.nodes) return null;
        var nodes = flatResult.nodes;
        var map = {};
        var root = null;

        nodes.forEach(function (n) {
            n.children = [];
            map[n.m_id] = n;
            if (n.m_parentId === -1) root = n;
        });

        nodes.forEach(function (n) {
            if (n.m_parentId !== -1 && map[n.m_parentId]) {
                map[n.m_parentId].children.push(n);
            }
        });
        return root;
    }

    function renderTree(flatResult) {
        var rootData = reconstructTree(flatResult);
        if (!rootData) return;

        var verLabel = flatResult.jqueryVersion ? ' (jQuery ' + flatResult.jqueryVersion + ')' : '';
        $('#selectedElement').text(rootData.tagName + (rootData.id ? '#' + rootData.id : '') + verLabel);

        var filterData = $('#filterData').is(':checked');
        var filterEvent = $('#filterEvent').val();

        var searchKeyword = $('#treeSearch').val().toLowerCase().trim();

        // Recursively check if a node or any of its descendants match the filter
        function checkVisibility(node) {
            var matchesDataFilter = !filterData || node.hasData;
            var matchesEventFilter = !filterEvent || (node.events && node.events[filterEvent]);

            // Search logic
            var matchesSearch = true;
            if (searchKeyword && node.searchIndex) {
                matchesSearch = node.searchIndex.indexOf(searchKeyword) !== -1;
            }

            var selfMatches = matchesDataFilter && matchesEventFilter && matchesSearch;

            var anyChildMatches = false;
            node.children.forEach(function (child) {
                if (checkVisibility(child)) anyChildMatches = true;
            });

            node._isVisible = selfMatches || anyChildMatches;
            node._selfMatches = selfMatches;
            return node._isVisible;
        }

        checkVisibility(rootData);

        // Calculate stats only for matching elements
        var matchingNodes = flatResult.nodes.filter(function (n) { return n._selfMatches; });

        var totalElements = matchingNodes.length;
        var elementsWithData = matchingNodes.filter(function (n) { return n.hasData; }).length;
        var elementsWithEvents = matchingNodes.filter(function (n) { return n.hasEvents; }).length;

        var statsText = totalElements + ' elements matching filters (' + elementsWithData + ' w/ data, ' + elementsWithEvents + ' w/ events)';
        if (flatResult.truncated) {
            statsText += ' <span style="color:#C41A16; font-weight:bold;">(Truncated)</span>';
        }
        $('#stats').html(statsText);

        $('#treeRoot').empty();
        if (rootData._isVisible) {
            $('#treeRoot').append(createNodeHtml(rootData, 0));
        } else {
            $('#treeRoot').append('<div class="no-content">No elements match the current filters.</div>');
        }
    }

    function createNodeHtml(node, depth) {
        var $node = $('<div class="tree-node"></div>');
        $node.css('--depth', depth);
        $node.data('ref-index', node.refIndex);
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

        // Render Data First
        if (node.hasData) {
            $details.append('<div class="section-header data">Data</div>');
            for (var key in node.data) {
                var item = node.data[key];
                var $prop = $('<div class="property data"></div>');

                $prop.append('<span class="property-name">' + key + '</span>: ');

                if (item.isObject) {
                    // Nếu là object, hiển thị JSON rút gọn hoặc chữ [Circular]/[DOM...] nếu replacer đã xử lý
                    var display = (typeof item.val === 'string') ? item.val : JSON.stringify(item.val, null, 2);
                    $prop.append('<span class="property-value json-view">' + display + '</span>');
                } else {
                    // Nếu là primitive (string, number, bool)
                    $prop.append('<span class="property-value">' + item.val + '</span>');
                }

                if (item.refIndex !== -1) { // Only show inspect link if there's a valid reference
                    $prop.append('<span class="jump-to-source inspect-data" style="margin-left:8px;" data-ref-index="' + item.refIndex + '" data-key="' + key + '">Inspect</span>');
                }
                $details.append($prop);
            }
        }

        // Render Events Second
        if (node.hasEvents) {
            $details.append('<div class="section-header events">Events</div>');
            for (var type in node.events) {
                node.events[type].forEach(function (h) {
                    var $eventProp = $('<div class="property event"></div>');
                    var badgeClass = "badge-" + h.type;
                    var badgeLabel = (h.type === 'regular') ? 'Direct' : h.type;

                    var header = '<span class="event-type">' + type + (h.namespace ? '<span class="event-info">.' + h.namespace + '</span>' : '') + '</span>';
                    header += '<span class="event-badge ' + badgeClass + '">' + badgeLabel + '</span>';
                    header += '<span class="jump-to-source" data-handler-index="' + h.handlerIndex + '">Jump to source</span>';
                    header += '<span class="trigger-btn" data-type="' + type + '" title="Manually trigger this event">Trigger</span>';

                    $eventProp.append(header);

                    var $detailsBox = $('<div class="event-details-box"></div>');
                    if (h.selector) {
                        $detailsBox.append('<div class="detail-row"><span class="detail-label">Filter:</span> <code>' + h.selector + '</code></div>');
                    }
                    if (h.delegator) {
                        $detailsBox.append('<div class="detail-row"><span class="detail-label">Bound on:</span> <code>' + h.delegator + '</code></div>');
                    }

                    $eventProp.append($detailsBox);
                    $eventProp.append('<div class="event-code">' + h.code + '</div>');
                    $details.append($eventProp);
                });
            }
        }

        $node.append($details);
        $label.on('click', function () {
            var isAlreadySelected = $(this).hasClass('selected');

            $('.tree-label').removeClass('selected');
            $('.section').removeClass('visible');

            if (!isAlreadySelected) {
                $(this).addClass('selected');
                $details.addClass('visible');
            }
        });

        if (visibleChildren.length > 0) {
            var $childrenContainer = $('<div class="tree-children"></div>');
            visibleChildren.forEach(function (child) { $childrenContainer.append(createNodeHtml(child, depth + 1)); });
            $node.append($childrenContainer);
        }
        return $node;
    }
});
