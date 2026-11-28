(() => {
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
        const submitInquiry = contactForm.querySelector('[data-inquiry-submit]');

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

    document.querySelectorAll('[data-service-request]').forEach((link) => {
        link.addEventListener('click', () => {
            const serviceSelect = document.querySelector('#contact-form select[name="service"]');
            if (serviceSelect) {
                serviceSelect.value = link.dataset.serviceRequest;
            }
        });
    });
})();
