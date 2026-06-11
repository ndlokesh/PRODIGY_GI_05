/**
 * AetherStyle - Neural Art Synthesis Application Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const modelStatusBadge = document.getElementById('model-status');
    const modelStatusText = modelStatusBadge.querySelector('.status-text');
    const stylizeBtn = document.getElementById('stylize-btn');
    const downloadBtn = document.getElementById('download-btn');
    const strengthSlider = document.getElementById('strength-slider');
    const strengthVal = document.getElementById('strength-val');
    const dualStyleToggle = document.getElementById('dual-style-toggle');
    const blendSettingsPanel = document.getElementById('blend-settings-panel');
    const ratioSlider = document.getElementById('ratio-slider');
    const ratioVal = document.getElementById('ratio-val');
    
    // Dropzones & Inputs
    const contentDropzone = document.getElementById('content-dropzone');
    const contentInput = document.getElementById('content-input');
    const contentPreview = document.getElementById('content-preview');
    const styleDropzone = document.getElementById('style-dropzone');
    const styleInput = document.getElementById('style-input');
    const stylePreview = document.getElementById('style-preview');
    
    // Presets
    const contentPresets = document.getElementById('content-presets');
    const stylePresets = document.getElementById('style-presets');
    const stylePresetsSecondary = document.getElementById('style-presets-secondary');
    
    // Webcam Elements
    const webcamTrigger = document.getElementById('webcam-trigger');
    const webcamModal = document.getElementById('webcam-modal');
    const webcamStream = document.getElementById('webcam-stream');
    const webcamCapture = document.getElementById('webcam-capture');
    const webcamClose = document.getElementById('webcam-close');
    
    // Canvas Outputs
    const outputBox = document.getElementById('output-box');
    const outputCanvas = document.getElementById('output-canvas');
    const contentCanvasRender = document.getElementById('content-canvas-render');
    const compareView = document.getElementById('compare-view');
    const compareOverlayBox = document.getElementById('compare-overlay-box');
    const compareHandleBar = document.getElementById('compare-handle-bar');
    const placeholderText = document.getElementById('placeholder-text');
    
    // Model Loading Progress
    const loadingPanel = document.getElementById('loading-panel');
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    const progressPct = document.getElementById('progress-pct');

    // Global App States
    let model = null;
    let webcamMediaStream = null;
    
    // Caches of images and stylized canvases to allow real-time (60fps) blending sliders
    let currentContentImg = null;
    let primaryStyleImg = null;
    let secondaryStyleImg = null;
    let isModelStylizing = false;
    
    // Cached canvas results of style transfer runs
    let cachedStylizedCanvas1 = null;
    let cachedStylizedCanvas2 = null;

    // Default file paths for preset assets
    let selectedContentPath = "images/content_city.png";
    let selectedStylePath = "images/style_starry.png";
    let selectedStyle2Path = "images/style_kandinsky.png";

    /* ==========================================================================
       1. Background Particles System (Dynamic Neural Network Canvas)
       ========================================================================== */
    function initBackgroundParticles() {
        const pCanvas = document.getElementById('background-particles');
        const pCtx = pCanvas.getContext('2d');
        let particles = [];
        const maxParticles = 60;
        const connectionDistance = 120;
        
        function resize() {
            pCanvas.width = window.innerWidth;
            pCanvas.height = window.innerHeight;
        }
        window.addEventListener('resize', resize);
        resize();
        
        // Particle Class
        class Particle {
            constructor() {
                this.x = Math.random() * pCanvas.width;
                this.y = Math.random() * pCanvas.height;
                this.vx = (Math.random() - 0.5) * 0.4;
                this.vy = (Math.random() - 0.5) * 0.4;
                this.radius = Math.random() * 2 + 1;
            }
            
            update() {
                this.x += this.vx;
                this.y += this.vy;
                
                if (this.x < 0 || this.x > pCanvas.width) this.vx *= -1;
                if (this.y < 0 || this.y > pCanvas.height) this.vy *= -1;
            }
            
            draw() {
                pCtx.beginPath();
                pCtx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                pCtx.fillStyle = 'rgba(0, 242, 254, 0.4)';
                pCtx.fill();
            }
        }
        
        for (let i = 0; i < maxParticles; i++) {
            particles.push(new Particle());
        }
        
        function animate() {
            pCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);
            
            // Draw connections
            for (let i = 0; i < particles.length; i++) {
                particles[i].update();
                particles[i].draw();
                
                for (let j = i + 1; j < particles.length; j++) {
                    const dx = particles[i].x - particles[j].x;
                    const dy = particles[i].y - particles[j].y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    
                    if (dist < connectionDistance) {
                        const alpha = (1 - dist / connectionDistance) * 0.15;
                        pCtx.beginPath();
                        pCtx.moveTo(particles[i].x, particles[i].y);
                        pCtx.lineTo(particles[j].x, particles[j].y);
                        pCtx.strokeStyle = `rgba(127, 0, 255, ${alpha})`;
                        pCtx.lineWidth = 0.8;
                        pCtx.stroke();
                    }
                }
            }
            requestAnimationFrame(animate);
        }
        animate();
    }
    initBackgroundParticles();

    /* ==========================================================================
       2. AI Model Loading & Initialization
       ========================================================================== */
    async function loadModels() {
        try {
            modelStatusBadge.className = 'status-badge loading';
            modelStatusText.textContent = 'Downloading Model Checkpoints...';
            
            // Initialize Magenta.js network
            model = new mi.ArbitraryStyleTransferNetwork();
            await model.initialize();
            
            // Set Ready UI Status
            modelStatusBadge.className = 'status-badge ready';
            modelStatusText.textContent = 'AI Engines Active';
            
            // Enable button
            checkStylizeButtonState();
        } catch (error) {
            console.error("Failed to load Neural Network models:", error);
            modelStatusText.textContent = 'Initialization Failed';
            modelStatusBadge.style.borderColor = 'red';
        }
    }
    
    // Start model loading
    loadModels();

    /* ==========================================================================
       3. Presets Handling & Dynamic Loading
       ========================================================================== */
    // Helper to select a thumbnail and mark active status
    function selectPreset(containerElement, selectedThumbnail, dataAttr) {
        containerElement.querySelectorAll('.preset-thumbnail').forEach(thumb => {
            thumb.classList.remove('selected');
        });
        selectedThumbnail.classList.add('selected');
        return selectedThumbnail.getAttribute(dataAttr);
    }
    
    // Set up Presets Event Listeners
    contentPresets.addEventListener('click', (e) => {
        const thumbnail = e.target.closest('.preset-thumbnail');
        if (!thumbnail) return;
        
        selectedContentPath = selectPreset(contentPresets, thumbnail, 'data-path');
        loadPresetToImage(selectedContentPath, contentPreview);
    });

    stylePresets.addEventListener('click', (e) => {
        const thumbnail = e.target.closest('.preset-thumbnail');
        if (!thumbnail) return;
        
        selectedStylePath = selectPreset(stylePresets, thumbnail, 'data-path');
        loadPresetToImage(selectedStylePath, stylePreview);
    });

    stylePresetsSecondary.addEventListener('click', (e) => {
        const thumbnail = e.target.closest('.preset-thumbnail');
        if (!thumbnail) return;
        
        selectedStyle2Path = selectPreset(stylePresetsSecondary, thumbnail, 'data-path');
        // Let's create an off-screen/preview element for the secondary style or just load it
        loadPresetToImage(selectedStyle2Path, null); // Will cache secondary image
    });

    // Helper to load presets safely into an img element
    function loadPresetToImage(src, previewElement) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = src;
        img.onload = () => {
            if (previewElement) {
                previewElement.src = src;
                previewElement.style.display = 'block';
                previewElement.closest('.dropzone').querySelector('.dropzone-text').style.display = 'none';
            }
            
            // Cache reference
            if (previewElement === contentPreview) {
                currentContentImg = img;
            } else if (previewElement === stylePreview) {
                primaryStyleImg = img;
            } else {
                secondaryStyleImg = img;
            }
            
            checkStylizeButtonState();
        };
    }

    // Load Initial Presets
    loadPresetToImage(selectedContentPath, contentPreview);
    loadPresetToImage(selectedStylePath, stylePreview);
    loadPresetToImage(selectedStyle2Path, null); // Cache secondary Kandinsky preset

    /* ==========================================================================
       4. Custom Image Upload Handlers (Drag & Drop)
       ========================================================================== */
    function setupDropzone(dropzone, inputEl, previewEl, type) {
        // Click action
        dropzone.addEventListener('click', () => inputEl.click());
        
        // Drag events
        ['dragenter', 'dragover'].forEach(eventName => {
            dropzone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropzone.classList.add('active');
            }, false);
        });
        
        ['dragleave', 'drop'].forEach(eventName => {
            dropzone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropzone.classList.remove('active');
            }, false);
        });
        
        // Drop event
        dropzone.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const files = dt.files;
            if (files.length) {
                inputEl.files = files;
                handleFileSelect(files[0], previewEl, type);
            }
        });
        
        // Input change
        inputEl.addEventListener('change', (e) => {
            const files = e.target.files;
            if (files.length) {
                handleFileSelect(files[0], previewEl, type);
            }
        });
    }

    setupDropzone(contentDropzone, contentInput, contentPreview, 'content');
    setupDropzone(styleDropzone, styleInput, stylePreview, 'style');

    function handleFileSelect(file, previewEl, type) {
        if (!file.type.startsWith('image/')) {
            alert('Please select an image file.');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            const src = e.target.result;
            const img = new Image();
            img.onload = () => {
                previewEl.src = src;
                previewEl.style.display = 'block';
                previewEl.closest('.dropzone').querySelector('.dropzone-text').style.display = 'none';
                
                // Cache reference
                if (type === 'content') {
                    currentContentImg = img;
                    // Deselect presets
                    contentPresets.querySelectorAll('.preset-thumbnail').forEach(t => t.classList.remove('selected'));
                } else {
                    primaryStyleImg = img;
                    // Deselect presets
                    stylePresets.querySelectorAll('.preset-thumbnail').forEach(t => t.classList.remove('selected'));
                }
                
                checkStylizeButtonState();
            };
            img.src = src;
        };
        reader.readAsDataURL(file);
    }

    // Check if we can activate stylize button
    function checkStylizeButtonState() {
        if (model && currentContentImg && primaryStyleImg && !isModelStylizing) {
            stylizeBtn.disabled = false;
        } else {
            stylizeBtn.disabled = true;
        }
    }

    /* ==========================================================================
       5. Webcam Capture Logic
       ========================================================================== */
    webcamTrigger.addEventListener('click', async (e) => {
        e.stopPropagation(); // Avoid triggering dropzone click
        try {
            webcamMediaStream = await navigator.mediaDevices.getUserMedia({ 
                video: { facingMode: 'user', width: 640, height: 480 },
                audio: false 
            });
            webcamStream.srcObject = webcamMediaStream;
            webcamModal.style.display = 'flex';
        } catch (err) {
            console.error("Webcam access error:", err);
            alert("Could not access camera. Please check your camera permissions.");
        }
    });

    function stopWebcam() {
        if (webcamMediaStream) {
            webcamMediaStream.getTracks().forEach(track => track.stop());
            webcamMediaStream = null;
        }
        webcamModal.style.display = 'none';
    }

    webcamClose.addEventListener('click', stopWebcam);

    webcamCapture.addEventListener('click', () => {
        if (!webcamMediaStream) return;
        
        // Create canvas off-screen to draw video frame
        const wCanvas = document.createElement('canvas');
        wCanvas.width = webcamStream.videoWidth || 640;
        wCanvas.height = webcamStream.videoHeight || 480;
        const wCtx = wCanvas.getContext('2d');
        
        // Mirror horizontally to match preview video
        wCtx.translate(wCanvas.width, 0);
        wCtx.scale(-1, 1);
        wCtx.drawImage(webcamStream, 0, 0, wCanvas.width, wCanvas.height);
        wCtx.setTransform(1,0,0,1,0,0); // Reset transform

        const dataUrl = wCanvas.toDataURL('image/png');
        const img = new Image();
        img.onload = () => {
            contentPreview.src = dataUrl;
            contentPreview.style.display = 'block';
            contentPreview.closest('.dropzone').querySelector('.dropzone-text').style.display = 'none';
            currentContentImg = img;
            
            // Deselect presets
            contentPresets.querySelectorAll('.preset-thumbnail').forEach(t => t.classList.remove('selected'));
            
            stopWebcam();
            checkStylizeButtonState();
        };
        img.src = dataUrl;
    });

    /* ==========================================================================
       6. Neural Style Transfer Execution & Pipeline
       ========================================================================== */
    stylizeBtn.addEventListener('click', async () => {
        if (!model || !currentContentImg || !primaryStyleImg || isModelStylizing) return;
        
        isModelStylizing = true;
        stylizeBtn.disabled = true;
        stylizeBtn.classList.add('processing');
        downloadBtn.disabled = true;
        
        // Show progress panel
        loadingPanel.style.display = 'flex';
        updateProgress("Preprocessing images...", 15);
        
        // Hide placeholder text and reset compare view
        placeholderText.style.display = 'none';
        compareView.style.display = 'none';
        outputCanvas.style.display = 'block';
        outputBox.classList.add('glow-purple');
        
        // Run asynchronously so browser UI doesn't freeze
        setTimeout(async () => {
            try {
                const isDualStyle = dualStyleToggle.checked;
                
                // Initialize output canvas dimensions to match content image proportionally
                const maxDim = 512; // Cap output size for fast model execution on screen
                let outW = currentContentImg.naturalWidth || currentContentImg.width;
                let outH = currentContentImg.naturalHeight || currentContentImg.height;
                
                if (outW > maxDim || outH > maxDim) {
                    const aspect = outW / outH;
                    if (outW > outH) {
                        outW = maxDim;
                        outH = Math.round(maxDim / aspect);
                    } else {
                        outH = maxDim;
                        outW = Math.round(maxDim * aspect);
                    }
                }
                
                outputCanvas.width = outW;
                outputCanvas.height = outH;
                contentCanvasRender.width = outW;
                contentCanvasRender.height = outH;
                
                // Create temporary canvas to scale down content image for the network
                const tempContentCanvas = document.createElement('canvas');
                tempContentCanvas.width = outW;
                tempContentCanvas.height = outH;
                tempContentCanvas.getContext('2d').drawImage(currentContentImg, 0, 0, outW, outH);
                
                // Keep the scaled original content on our render canvas for the before/after overlay
                contentCanvasRender.getContext('2d').drawImage(tempContentCanvas, 0, 0);
                
                updateProgress("Running neural network pass 1...", 40);
                
                // Run Style Transfer for primary style
                const styleData1 = await model.stylize(tempContentCanvas, primaryStyleImg);
                
                // Cache result of style 1
                cachedStylizedCanvas1 = document.createElement('canvas');
                cachedStylizedCanvas1.width = outW;
                cachedStylizedCanvas1.height = outH;
                cachedStylizedCanvas1.getContext('2d').putImageData(styleData1, 0, 0);
                
                if (isDualStyle && secondaryStyleImg) {
                    updateProgress("Running neural network pass 2...", 75);
                    // Run Style Transfer for secondary style
                    const styleData2 = await model.stylize(tempContentCanvas, secondaryStyleImg);
                    
                    // Cache result of style 2
                    cachedStylizedCanvas2 = document.createElement('canvas');
                    cachedStylizedCanvas2.width = outW;
                    cachedStylizedCanvas2.height = outH;
                    cachedStylizedCanvas2.getContext('2d').putImageData(styleData2, 0, 0);
                } else {
                    cachedStylizedCanvas2 = null;
                }
                
                updateProgress("Blending textures...", 95);
                
                // Draw output to main canvas
                renderBlendedOutput();
                
                // Setup split slider view
                setupSplitSlider();
                
                updateProgress("Complete!", 100);
                setTimeout(() => {
                    loadingPanel.style.display = 'none';
                }, 800);
                
                downloadBtn.disabled = false;
                
            } catch (err) {
                console.error("Inference failure:", err);
                alert("Stylization failed during network inference. Please make sure WebGL is enabled.");
                placeholderText.style.display = 'flex';
                outputBox.classList.remove('glow-purple');
            } finally {
                isModelStylizing = false;
                stylizeBtn.classList.remove('processing');
                checkStylizeButtonState();
            }
        }, 50);
    });

    function updateProgress(text, percentage) {
        progressText.textContent = text;
        progressPct.textContent = `${percentage}%`;
        progressFill.style.width = `${percentage}%`;
    }

    /* ==========================================================================
       7. Sliders & Live Real-Time GPU Canvas Blending
       ========================================================================== */
    // Helper to blend cached images instantly using HTML5 Canvas Composition
    function renderBlendedOutput() {
        if (!cachedStylizedCanvas1) return;
        
        const outW = outputCanvas.width;
        const outH = outputCanvas.height;
        const oCtx = outputCanvas.getContext('2d');
        oCtx.clearRect(0, 0, outW, outH);
        
        // Create an offscreen buffer canvas to draw the stylized combination
        const bufferCanvas = document.createElement('canvas');
        bufferCanvas.width = outW;
        bufferCanvas.height = outH;
        const bCtx = bufferCanvas.getContext('2d');
        
        const isDualStyle = dualStyleToggle.checked;
        
        if (isDualStyle && cachedStylizedCanvas2) {
            const blendRatio = ratioSlider.value / 100; // 0 to 1
            // Draw Style 1 (Primary)
            bCtx.drawImage(cachedStylizedCanvas1, 0, 0);
            
            // Draw Style 2 (Secondary) with opacity overlay
            bCtx.globalAlpha = blendRatio;
            bCtx.drawImage(cachedStylizedCanvas2, 0, 0);
            bCtx.globalAlpha = 1.0; // reset
        } else {
            // Only primary style
            bCtx.drawImage(cachedStylizedCanvas1, 0, 0);
        }
        
        // Now blend this combined style canvas with original content based on strength slider
        const strength = strengthSlider.value / 100; // 0 to 1
        
        // Draw original content image first
        oCtx.drawImage(currentContentImg, 0, 0, outW, outH);
        
        // Draw stylized result over it with opacity
        oCtx.globalAlpha = strength;
        oCtx.drawImage(bufferCanvas, 0, 0);
        oCtx.globalAlpha = 1.0; // reset
    }

    // Strength Slider Change
    strengthSlider.addEventListener('input', () => {
        strengthVal.textContent = `${strengthSlider.value}%`;
        renderBlendedOutput();
    });

    // Ratio Slider Change
    ratioSlider.addEventListener('input', () => {
        const val1 = 100 - ratioSlider.value;
        const val2 = ratioSlider.value;
        ratioVal.textContent = `${val1}% / ${val2}%`;
        renderBlendedOutput();
    });

    // Dual Style Checkbox Switch
    dualStyleToggle.addEventListener('change', () => {
        if (dualStyleToggle.checked) {
            blendSettingsPanel.classList.add('active');
        } else {
            blendSettingsPanel.classList.remove('active');
        }
        
        // Re-render immediately if we already did style transfer
        if (cachedStylizedCanvas1) {
            // Note: If they toggle dual style ON but we haven't computed style 2 yet,
            // we should warn or run transfer. For smoothness, we re-stylize if needed
            if (dualStyleToggle.checked && !cachedStylizedCanvas2) {
                // If they checked it, trigger a re-stylization
                stylizeBtn.click();
            } else {
                renderBlendedOutput();
            }
        }
    });

    /* ==========================================================================
       8. Before/After Split View Comparison Slider
       ========================================================================== */
    function setupSplitSlider() {
        compareView.style.display = 'block';
        
        // Set initial slider split point (50%)
        const splitPct = 0.50;
        updateSplitWidth(splitPct);
        
        // Add events
        let isDragging = false;
        
        compareHandleBar.addEventListener('mousedown', () => isDragging = true);
        window.addEventListener('mouseup', () => isDragging = false);
        
        // Touch supports
        compareHandleBar.addEventListener('touchstart', () => isDragging = true);
        window.addEventListener('touchend', () => isDragging = false);
        
        outputBox.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            handleSplitMove(e.clientX);
        });
        
        outputBox.addEventListener('touchmove', (e) => {
            if (!isDragging) return;
            if (e.touches.length > 0) {
                handleSplitMove(e.touches[0].clientX);
            }
        });
        
        // Clicking directly on output box to reposition slider
        outputBox.addEventListener('click', (e) => {
            // Ensure we aren't clicking handle button specifically (handle handles itself)
            if (e.target !== compareHandleBar && !isDragging) {
                handleSplitMove(e.clientX);
            }
        });
        
        function handleSplitMove(clientX) {
            const boxRect = outputBox.getBoundingClientRect();
            let relativeX = clientX - boxRect.left;
            
            // Constrain between 0 and rect width
            if (relativeX < 0) relativeX = 0;
            if (relativeX > boxRect.width) relativeX = boxRect.width;
            
            const pct = relativeX / boxRect.width;
            updateSplitWidth(pct);
        }
        
        function updateSplitWidth(pct) {
            const pctVal = pct * 100;
            // Crop the content overlay container
            compareOverlayBox.style.clipPath = `polygon(0 0, ${pctVal}% 0, ${pctVal}% 100%, 0 100%)`;
            compareHandleBar.style.left = `${pctVal}%`;
        }
    }

    /* ==========================================================================
       9. Image Exports (Download)
       ========================================================================== */
    downloadBtn.addEventListener('click', () => {
        if (!cachedStylizedCanvas1) return;
        
        // Create an export link
        const link = document.createElement('a');
        link.download = `stylized_aetherart_${Date.now()}.png`;
        link.href = outputCanvas.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    });

});
