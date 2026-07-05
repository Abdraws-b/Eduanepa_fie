function showSystemAlert(title, message, type = 'success') {
    return new Promise((resolve) => {
        const overlay = document.getElementById("system-notification-overlay");
        
        // Fill the UI with your data
        document.getElementById("sys-title").innerText = title;
        document.getElementById("sys-message").innerText = message;
        document.getElementById("sys-icon").innerText = (type === 'confirm') ? '❓' : (type === 'error' ? '❌' : '✅');
        
        // Handle Button Visibility
        const secondaryBtn = document.getElementById("sys-btn-secondary");
        secondaryBtn.style.display = (type === 'confirm') ? 'inline-block' : 'none';

        overlay.style.display = "flex";

        // Logic for "Okay"
        document.getElementById("sys-btn-primary").onclick = () => {
            overlay.style.display = "none";
            resolve(true); 
        };

        // Logic for "Cancel"
        secondaryBtn.onclick = () => {
            overlay.style.display = "none";
            resolve(false); 
        };
    });
}