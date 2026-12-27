(function () {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const form = loginForm || registerForm;

    if (!form) {
        return;
    }

    const formMessage = document.getElementById('formMessage');
    const submitButton = form.querySelector('button[type="submit"]');

    form.querySelectorAll('[data-password-toggle]').forEach(function (toggle) {
        toggle.addEventListener('click', function () {
            const passwordInput = document.getElementById(toggle.getAttribute('aria-controls'));
            const isVisible = passwordInput.type === 'text';
            passwordInput.type = isVisible ? 'password' : 'text';
            toggle.setAttribute('aria-pressed', String(!isVisible));
            toggle.setAttribute(
                'aria-label',
                `${isVisible ? 'Show' : 'Hide'} ${passwordInput.id === 'confirmPassword' ? 'confirm password' : 'password'}`
            );
            passwordInput.focus();
        });
    });

    function setFormMessage(message, type) {
        formMessage.textContent = message;
        formMessage.classList.toggle('error-message', type === 'error');
        formMessage.classList.toggle('success-message', type === 'success');
    }

    function markFieldError(input) {
        input.classList.add('input-error');
        input.focus();
    }

    form.querySelectorAll('input').forEach(function (input) {
        input.addEventListener('input', function () {
            input.classList.remove('input-error');
            if (formMessage.textContent) {
                setFormMessage('', '');
            }
        });
    });

    form.addEventListener('submit', async function (event) {
        event.preventDefault();

        const nameInput = document.getElementById('name');
        const emailInput = document.getElementById('email');
        const passwordInput = document.getElementById('password');
        const confirmPasswordInput = document.getElementById('confirmPassword');
        const name = nameInput ? nameInput.value.trim() : '';
        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (registerForm && !/^[A-Za-z\s'-]{2,50}$/.test(name)) {
            markFieldError(nameInput);
            setFormMessage('Name must be 2–50 characters and use only letters, spaces, apostrophes, and hyphens.', 'error');
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            markFieldError(emailInput);
            setFormMessage('Please enter a valid email address.', 'error');
            return;
        }

        if (password.length < 6 || password.length > 128) {
            markFieldError(passwordInput);
            setFormMessage('Password must be between 6 and 128 characters long.', 'error');
            return;
        }

        if (registerForm && (!/[A-Za-z]/.test(password) || !/\d/.test(password))) {
            markFieldError(passwordInput);
            setFormMessage('Password must include both letters and numbers.', 'error');
            return;
        }

        if (registerForm && password !== confirmPasswordInput.value) {
            markFieldError(confirmPasswordInput);
            setFormMessage('Passwords do not match. Please try again.', 'error');
            return;
        }

        const payload = { email: email, password: password };
        let endpoint = '/api/login';
        if (registerForm) {
            payload.name = name;
            endpoint = '/api/register';
        } else {
            payload.remember_me = document.getElementById('rememberMe').checked;
        }

        submitButton.disabled = true;
        setFormMessage(registerForm ? 'Creating your account…' : 'Signing you in…', 'success');

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
            });
            const result = await response.json();

            if (!response.ok) {
                setFormMessage(result.error || 'Unable to complete your request.', 'error');
                if (response.status === 401) {
                    markFieldError(emailInput);
                    markFieldError(passwordInput);
                } else if (response.status === 409) {
                    markFieldError(emailInput);
                }
                return;
            }

            setFormMessage(registerForm ? 'Account created. Redirecting…' : 'Sign-in successful. Redirecting…', 'success');
            window.location.assign('dashboard.html');
        } catch (error) {
            console.error('Authentication request failed:', error);
            setFormMessage('Could not connect to the server. Make sure the app server is running and try again.', 'error');
        } finally {
            submitButton.disabled = false;
        }
    });
}());
