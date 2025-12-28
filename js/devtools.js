//add new sidebar to the elements' tab
chrome.devtools.panels.elements.createSidebarPane(
	"jQuery Inspector",
	function (sidebar) {
		function updateElementProperties() {
			sidebar.setPage("../pages/dataEventInspector.html");
		}
		updateElementProperties();
		chrome.devtools.panels.elements.onSelectionChanged.addListener(updateElementProperties);
	}
);
