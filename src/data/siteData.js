const site = {
    name: 'Hanvika IT Solutions',
    phone: '+91 9885138489',
    phoneLink: '+919885138489',
    whatsappNumber: '919885138489',
    location: 'Guntur - 522002, Andhra Pradesh, India',
    serviceArea: 'Guntur & Surrounding Regions across Andhra Pradesh',
    baseUrl: 'https://hanvikaits.onrender.com',
    description: 'Hanvika IT Solutions in Guntur offers professional computer & laptop troubleshooting, networking, firewall setup, VPN, cloud NAS backup, Windows/Linux servers, antivirus, and reliable Computer Annual Maintenance Contracts (AMCs).',
};

const theme = {
    background: '#090718',
    surface: '#11102a',
    text: '#f3f2ff',
    accent: '#4de3e5',
    fontPreset: 'modern',
    autoMatch: false,
};
const toolsPage = require('./toolsPage');

const overview = [
    { title: 'Firewall & Cyber Security', description: 'Fortinet, Sophos, IPS/IDS & VPN', serviceId: 'security' },
    { title: 'Office LAN & Tally Sharing', description: 'Centralized Server & Multi-System', serviceId: 'lan-setup' },
    { title: 'Windows & Linux OS/Servers', description: 'Active Directory, DNS, Hyper-V, Ubuntu', serviceId: 'os-server' },
    { title: 'Advanced Networking', description: 'Mesh Wi-Fi, P2P Wireless Links & VPN', serviceId: 'networking' },
];

const homeSectionOrder = ['home', 'services', 'freelancing', 'estimator', 'contact'];
const homeSectionVisibility = {
    home: true,
    services: true,
    freelancing: true,
    estimator: true,
    contact: true,
};

const services = [
    {
        id: 'security',
        navLabel: 'Cyber Security',
        label: '01 / SECURITY',
        icon: 'SEC',
        accent: 'cyan',
        title: 'Complete Firewall & Network Security Services',
        summary: 'Advanced Network & Cyber Security Solutions to safeguard your enterprise network, data, and communications against modern cyber threats and malware vulnerabilities.',
        images: [
            { image: 'service-security-firewall.svg', alt: 'Illustration of firewall and network security' },
            { image: 'service-security-monitoring.svg', alt: 'Illustration of threat monitoring and response' },
        ],
        features: [
            {
                title: 'Hardware & Software Firewall Setup',
                description: 'Expert installation and configuration of enterprise-grade firewalls, including Fortinet, Sophos, Cisco, and native Windows/Linux options.',
            },
            {
                title: 'Inbound & Outbound Rules Control',
                description: 'Customized security rule definitions and precise port-forwarding configurations tailored to your operational security policies.',
            },
            {
                title: 'Secure Remote Access & VPN',
                description: 'Encrypted Site-to-Site and Client-to-Site VPN deployments for secure remote work and branch office interconnectivity.',
            },
            {
                title: 'Threat & Intrusion Prevention',
                description: 'Deployment of active Intrusion Prevention Systems (IPS) and Intrusion Detection Systems (IDS) to intercept and block hacking attempts and malware.',
            },
            {
                title: 'Traffic Monitoring & Support',
                description: 'Network traffic analysis, regular security audits, proactive maintenance, and troubleshooting support for connected devices.',
            },
        ],
    },
    {
        id: 'lan-setup',
        navLabel: 'Office LAN',
        label: '02 / OFFICE NETWORK',
        icon: 'LAN',
        accent: 'blue',
        title: 'Small Office LAN & Application Sharing Setup',
        summary: 'Reliable Local Network designed to power daily business operations for small offices and commercial spaces.',
        images: [
            { image: 'service-lan-office.svg', alt: 'Illustration of a small office LAN' },
            { image: 'service-lan-sharing.svg', alt: 'Illustration of office file, Tally, and printer sharing' },
        ],
        features: [
            {
                title: 'Multi-System Connectivity',
                description: 'Seamless networking for 4–5 computer workstations within a unified office setup.',
            },
            {
                title: 'Seamless Data & Printer Sharing',
                description: 'Efficient local network configuration for instant file, folder, and printer sharing across devices.',
            },
            {
                title: 'Tally & Business Application Access',
                description: 'Centralized server-to-client network setup for smooth access to Tally Prime and business software.',
            },
            {
                title: 'Included LAN Features',
                items: [
                    'Structured Cabling & Cable Management',
                    'High-Performance Wi-Fi Router & Gigabit Switch Setup',
                    'Central Storage & Shared Folder Permissions',
                    'Proactive Troubleshooting & Maintenance Support',
                ],
            },
        ],
    },
    {
        id: 'amc',
        navLabel: 'Network AMC',
        label: '03 / MAINTENANCE',
        icon: 'AMC',
        accent: 'green',
        title: 'Office Network AMC – Annual Maintenance Contract',
        summary: 'Comprehensive maintenance, proactive troubleshooting, and expert technical support to ensure your office network operates continuously.',
        images: [
            { image: 'service-amc-monitoring.svg', alt: 'Illustration of proactive network maintenance' },
            { image: 'service-amc-support.svg', alt: 'Illustration of onsite network support' },
        ],
        features: [
            { title: 'Network Health Checks', description: 'Routine diagnostics and proactive monitoring to prevent unexpected network downtime.' },
            { title: 'Router & Switch Maintenance', description: 'Configuration management, performance tuning, and firmware updates.' },
            { title: 'Wi-Fi & LAN Troubleshooting', description: 'Rapid resolution for speed drops, connection drops, and local network issues.' },
            { title: 'Internet & ISP Link Support', description: 'ISP link monitoring, failure troubleshooting, and redundant failover management.' },
            { title: 'File & Printer Sharing Support', description: 'Secure local network setup for shared printers, storage, and folder access.' },
            { title: 'Network Configuration Support', description: 'Ongoing adjustments to IP settings, bandwidth allocation, and firewall parameters.' },
            { title: 'Periodic Preventive Maintenance', description: 'Scheduled system reviews to identify and address potential risks early.' },
            { title: 'On-Demand Technical Support', description: 'Dedicated assistance for sudden network disruptions and system errors in Guntur.' },
        ],
    },
    {
        id: 'antivirus',
        navLabel: 'Endpoint Security',
        label: '04 / ENDPOINTS',
        icon: 'AV',
        accent: 'violet',
        title: 'Antivirus & Internet Security Solutions',
        summary: 'We assess your computer usage and requirements to recommend, supply, install, and configure the right security solution.',
        images: [
            { image: 'service-endpoint-protection.svg', alt: 'Illustration of antivirus and endpoint protection' },
            { image: 'service-endpoint-backup.svg', alt: 'Illustration of endpoint backup and recovery' },
        ],
        features: [
            {
                title: 'Antivirus Protection',
                description: 'Essential defense against viruses, malware, trojans, and common system threats.',
                items: ['Real-time System Scanning', 'Malware & Virus Removal', 'USB Drive Protection'],
            },
            {
                title: 'Internet Security',
                description: 'Advanced protection for safe web browsing, online banking, and network threat defense.',
                items: ['Safe Web Browsing & Anti-Phishing', 'Banking & Payment Shield', 'Two-Way Personal Firewall'],
            },
            {
                title: 'Total Security & Backup',
                description: 'Comprehensive protection featuring privacy tools, ransomware shield, and backup.',
                items: ['Anti-Ransomware & Encryption', 'Data Backup & Recovery', 'Security Optimization'],
            },
        ],
    },
    {
        id: 'warranty',
        navLabel: 'Warranty Help',
        label: '05 / HARDWARE',
        icon: 'HW',
        accent: 'amber',
        title: 'IT Hardware Warranty Guidance',
        summary: 'We provide technical guidance and administrative support for warranty registration, status verification, and claim assistance for IT hardware and office electronics.',
        images: [
            { image: 'service-warranty-check.svg', alt: 'Illustration of an IT hardware warranty coverage check' },
            { image: 'service-warranty-support.svg', alt: 'Illustration of warranty registration and claim assistance' },
        ],
        features: [
            {
                title: 'Supported Devices',
                items: ['Laptops', 'Inkjet Printers', 'Desktop PCs', 'Laser Printers', 'All-in-One Systems', 'Scanners', 'Computer Monitors', 'Multi-Function Devices'],
            },
            {
                title: 'Our Services',
                items: [
                    'Warranty Registration Assistance',
                    'Warranty Validity & Coverage Check',
                    'Invoice, Serial Number & Documentation Support',
                    'Service Ticket & Complaint Registration',
                    'Authorized Service Center Guidance',
                    'Warranty Claim Precautions & Best Practices',
                ],
            },
            {
                title: 'Important Notice',
                description: 'Warranty terms, registration procedures, and coverage eligibility are decided solely by respective manufacturers. Our role is limited to technical guidance and administrative assistance. Final approval for warranty claims, repairs, or replacements rests entirely with the original product manufacturer.',
            },
        ],
    },
    {
        id: 'os-server',
        navLabel: 'Servers & OS',
        label: '06 / SYSTEMS',
        icon: 'OS',
        accent: 'indigo',
        title: 'Windows OS & Server Solutions',
        summary: 'Professional installation, configuration, security hardening, and support for desktop systems and enterprise servers.',
        images: [
            { image: 'service-server-infrastructure.svg', alt: 'Illustration of Windows and Linux server infrastructure' },
            { image: 'service-server-platforms.svg', alt: 'Illustration of workstation and server platform support' },
        ],
        features: [
            {
                title: 'Windows Desktop (Home & Pro)',
                items: [
                    'Clean Windows Installation & OS Upgrades',
                    'Genuine Licensing & Activation',
                    'Driver Installation & Performance Optimization',
                    'Remote Desktop (RDP) Configuration',
                    'User Accounts, Security & Privacy Settings',
                    'BSOD, System Crash & Software Troubleshooting',
                ],
            },
            {
                title: 'Windows Server (Std & Datacenter)',
                items: [
                    'Windows Server Deployment & Configuration',
                    'Active Directory, DNS & DHCP Setup',
                    'File & Print Server Configuration',
                    'Hyper-V Virtualization & Clustering',
                    'Group Policy (GPO) & RBAC Management',
                    'Server Security Hardening & Maintenance',
                ],
            },
            {
                title: 'Linux Server Solutions',
                description: 'Ubuntu • Debian • CentOS • RHEL',
                items: [
                    'Web Server Setup (Nginx & Apache)',
                    'MySQL & PostgreSQL Database Server',
                    'Mail Server & SSH Secure Access',
                    'Cron Jobs & Shell Scripting',
                    'Automated Backup & Disaster Recovery',
                    'CPU, Memory & Storage Optimization',
                ],
            },
        ],
    },
    {
        id: 'networking',
        navLabel: 'Advanced Networking',
        label: '07 / CONNECTIVITY',
        icon: 'NET',
        accent: 'teal',
        title: 'Advanced Networking Solutions',
        summary: 'End-to-end networking solutions tailored for homes, offices, retail stores, commercial enterprises, schools, hospitals, and multi-story buildings.',
        images: [
            { image: 'service-network-mesh.svg', alt: 'Illustration of mesh Wi-Fi coverage across multiple floors' },
            { image: 'service-network-p2p.svg', alt: 'Illustration of a point-to-point wireless link' },
        ],
        features: [
            { title: 'Multi-Floor Mesh Wi-Fi', description: 'Seamless wireless coverage across all floors using a single Network Name (SSID), eliminating dead zones.' },
            { title: 'Point-to-Point (P2P) Wireless Links', description: 'High-performance wireless bridging to connect separate office buildings without physical cabling.' },
            { title: 'Branch-to-Branch VPN', description: 'Encrypted, secure site-to-site VPN solutions to interconnect remote office locations.' },
            { title: 'Multi-WAN & Load Balancing', description: 'Multiple ISP internet connections for redundancy, failover, and optimized bandwidth.' },
            { title: 'Personal Cloud Storage', description: 'On-premise private cloud systems for secure remote access to documents, files, and Tally data.' },
            { title: 'Multi-User RDP Server Setup', description: 'Multi-session host configurations allowing simultaneous remote user access to a server environment.' },
        ],
    },
];

const freelancing = {
    eyebrow: 'INDEPENDENT IT SUPPORT / GUNTUR',
    title: 'Freelancing',
    highlight: 'Services & Skills',
    description: 'Practical IT help for small businesses and offices, from a reliable network setup to everyday system support.',
    cards: [
        {
            icon: 'LAN',
            title: 'Networking & Wi-Fi',
            description: 'Office LAN, structured cabling, router and switch setup, mesh Wi-Fi, and secure VPN connections.',
        },
        {
            icon: 'SEC',
            title: 'Security & Protection',
            description: 'Firewall configuration, endpoint protection, access controls, and practical security checks for office systems.',
        },
        {
            icon: 'OS',
            title: 'Windows & Linux',
            description: 'Desktop and server installation, Active Directory, DNS, file sharing, remote access, and Linux server setup.',
        },
        {
            icon: 'IT',
            title: 'Troubleshooting & Support',
            description: 'Help with connectivity, system performance, printers, Tally access, backups, and routine IT maintenance.',
        },
    ],
    contactLabel: 'Discuss an IT project',
};

const estimator = {
    defaults: {
        systems: 5,
        servers: 1,
        firewall: true,
        tally: true,
        antivirus: true,
        vpn: false,
    },
    rates: {
        perSystem: 900,
        perServer: 4500,
        firewall: 3500,
        tally: 1500,
        antivirusPerSystem: 500,
        vpn: 2500,
    },
};

module.exports = {
    estimator,
    freelancing,
    homeSectionOrder,
    homeSectionVisibility,
    overview,
    services,
    site,
    theme,
    toolsPage,
};
