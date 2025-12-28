//add new sidebar to the elements' tab
chrome.devtools.panels.elements.createSidebarPane(
	"Data & Events Tree",
	function (sidebar) {
		function updateElementProperties() {
			sidebar.setPage("../pages/dataEventInspector.html");
		}
		updateElementProperties();
		chrome.devtools.panels.elements.onSelectionChanged.addListener(updateElementProperties);
	}
);
