(() => {
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js')
                .catch((error) => console.error('Service worker registration failed:', error));
        });
    }

    const menuToggle = document.querySelector('[data-menu-toggle]');
    const mobileMenu = document.getElementById('mobile-menu');

    if (menuToggle && mobileMenu) {
        const closeMenu = () => {
            mobileMenu.hidden = true;
            menuToggle.setAttribute('aria-expanded', 'false');
            menuToggle.setAttribute('aria-label', 'Open navigation menu');
        };

        menuToggle.addEventListener('click', () => {
            const isOpening = mobileMenu.hidden;
            mobileMenu.hidden = !isOpening;
            menuToggle.setAttribute('aria-expanded', String(isOpening));
            menuToggle.setAttribute('aria-label', isOpening ? 'Close navigation menu' : 'Open navigation menu');
        });

        mobileMenu.addEventListener('click', (event) => {
            if (event.target.closest('a')) {
                closeMenu();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                closeMenu();
            }
        });
    }

    const estimateForm = document.getElementById('estimate-form');
    if (estimateForm) {
        const systemCount = estimateForm.elements.systems;
        const serverCount = estimateForm.elements.servers;
        const totalOutput = document.getElementById('estimate-total');
        const systemsOutput = document.getElementById('system-count-value');
        const serversOutput = document.getElementById('server-count-value');
        const whatsappLink = document.getElementById('estimate-whatsapp');
        const rates = {
            system: Number(estimateForm.dataset.rateSystem),
            server: Number(estimateForm.dataset.rateServer),
            firewall: Number(estimateForm.dataset.rateFirewall),
            tally: Number(estimateForm.dataset.rateTally),
            antivirus: Number(estimateForm.dataset.rateAntivirus),
            vpn: Number(estimateForm.dataset.rateVpn),
        };

        const calculateEstimate = () => {
            const systems = Number(systemCount.value);
            const servers = Number(serverCount.value);
            let total = systems * rates.system + servers * rates.server;

            if (estimateForm.elements.firewall.checked) total += rates.firewall;
            if (estimateForm.elements.tally.checked) total += rates.tally;
            if (estimateForm.elements.antivirus.checked) total += systems * rates.antivirus;
            if (estimateForm.elements.vpn.checked) total += rates.vpn;

            systemsOutput.value = `${systems} ${systems === 1 ? 'system' : 'systems'}`;
            serversOutput.value = `${servers} ${servers === 1 ? 'server' : 'servers'}`;
            totalOutput.value = `₹ ${total.toLocaleString('en-IN')}`;

            const summary = [
                `Annual estimate: ₹${total.toLocaleString('en-IN')}`,
                `${systems} workstation(s)`,
                `${servers} server(s)`,
                'Please confirm the scope and final quote.',
            ].join('\n');

            whatsappLink.href = `https://wa.me/${estimateForm.dataset.whatsappNumber}?text=${encodeURIComponent(summary)}`;
        };

        estimateForm.addEventListener('input', calculateEstimate);
        estimateForm.addEventListener('change', calculateEstimate);
        calculateEstimate();
    }

    const contactForm = document.getElementById('contact-form');
    if (contactForm) {
        const status = document.getElementById('contact-status');
        const phoneInput = contactForm.elements.phone;
        const serviceSelect = contactForm.elements.service;
        const submitInquiry = contactForm.querySelector('[data-inquiry-submit]');
        const requestedService = new URLSearchParams(window.location.search).get('service');
        if (requestedService && Array.from(serviceSelect.options).some((option) => option.value === requestedService)) {
            serviceSelect.value = requestedService;
        }

        contactForm.addEventListener('input', () => {
            phoneInput.setCustomValidity('');
        });

        const prepareInquiry = () => {
            const phoneDigits = phoneInput.value.replace(/\D/g, '');
            phoneInput.setCustomValidity(
                phoneDigits.length < 10 || phoneDigits.length > 15
                    ? 'Please enter a valid phone number.'
                    : '',
            );

            if (!contactForm.reportValidity()) return;
            phoneInput.setCustomValidity('');

            const formData = new FormData(contactForm);
            const message = [
                'Hello Hanvika IT Solutions,',
                '',
                `Name: ${formData.get('name').trim()}`,
                `Phone: ${formData.get('phone').trim()}`,
                `Service required: ${formData.get('service')}`,
                `Message: ${formData.get('message').trim()}`,
            ].join('\n');

            const whatsappUrl = `https://wa.me/${contactForm.dataset.whatsappNumber}?text=${encodeURIComponent(message)}`;
            window.open(whatsappUrl, '_blank', 'noopener,noreferrer');

            status.replaceChildren();
            status.hidden = false;
            status.append(document.createTextNode('Review the prepared message in WhatsApp and press Send. If it did not open, '));
            const fallbackLink = document.createElement('a');
            fallbackLink.href = whatsappUrl;
            fallbackLink.target = '_blank';
            fallbackLink.rel = 'noopener noreferrer';
            fallbackLink.textContent = 'open the prepared WhatsApp message';
            status.append(fallbackLink);
        };

        submitInquiry.addEventListener('click', prepareInquiry);
        contactForm.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && event.target.matches('input')) {
                event.preventDefault();
                prepareInquiry();
            }
        });
    }

    document.querySelectorAll('[data-open-service]').forEach((button) => {
        const serviceDialog = document.getElementById(`service-dialog-${button.dataset.openService}`);
        button.addEventListener('click', () => serviceDialog.showModal());
    });

    document.querySelectorAll('[data-close-service]').forEach((button) => {
        button.addEventListener('click', () => button.closest('dialog').close());
    });

    document.querySelectorAll('[data-service-dialog]').forEach((dialog) => {
        dialog.addEventListener('click', (event) => {
            if (event.target === dialog) {
                dialog.close();
            }
        });
    });

    const imageLightbox = document.getElementById('image-lightbox');
    const lightboxImage = document.getElementById('lightbox-image');
    const lightboxCaption = document.getElementById('lightbox-caption');
    const lightboxCounter = document.getElementById('lightbox-counter');
    if (imageLightbox && lightboxImage && lightboxCaption && lightboxCounter) {
        const previousImage = imageLightbox.querySelector('[data-lightbox-previous]');
        const nextImage = imageLightbox.querySelector('[data-lightbox-next]');
        const closeLightbox = imageLightbox.querySelector('[data-close-lightbox]');
        if (previousImage && nextImage && closeLightbox) {
            let activeImages = [];
            let activeImageIndex = 0;

            const renderLightboxImage = () => {
                const image = activeImages[activeImageIndex];
                lightboxImage.src = image.src;
                lightboxImage.alt = image.alt;
                lightboxCaption.textContent = image.caption;
                lightboxCounter.textContent = `${activeImageIndex + 1} of ${activeImages.length}`;
                previousImage.disabled = activeImages.length < 2;
                nextImage.disabled = activeImages.length < 2;
            };

            document.querySelectorAll('[data-service-dialog]').forEach((dialog) => {
                const imageButtons = Array.from(dialog.querySelectorAll('[data-lightbox-image]'));
                imageButtons.forEach((button, index) => {
                    button.addEventListener('click', () => {
                        activeImages = imageButtons.map((imageButton) => ({
                            src: imageButton.dataset.imageSrc,
                            alt: imageButton.dataset.imageAlt,
                            caption: imageButton.dataset.imageCaption,
                        }));
                        activeImageIndex = index;
                        renderLightboxImage();
                        imageLightbox.showModal();
                    });
                });
            });

            previousImage.addEventListener('click', () => {
                activeImageIndex = (activeImageIndex - 1 + activeImages.length) % activeImages.length;
                renderLightboxImage();
            });

            nextImage.addEventListener('click', () => {
                activeImageIndex = (activeImageIndex + 1) % activeImages.length;
                renderLightboxImage();
            });

            closeLightbox.addEventListener('click', () => imageLightbox.close());
            imageLightbox.addEventListener('click', (event) => {
                if (event.target === imageLightbox) {
                    imageLightbox.close();
                }
            });

            document.addEventListener('keydown', (event) => {
                if (!imageLightbox.open) return;

                if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    previousImage.click();
                } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    nextImage.click();
                }
            });
        }
    }
})();
