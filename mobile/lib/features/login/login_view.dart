import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:stacked/stacked.dart';

import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../services/session_service.dart';

class LoginViewModel extends BaseViewModel {
  final _session = locator<SessionService>();
  final email = TextEditingController();
  final password = TextEditingController();
  String? message;
  bool hidden = true;

  /// Pratyek error la navin — `Shake` parat chalto.
  int errors = 0;

  String? get blocked => _session.blockedReason;

  void toggleHidden() {
    hidden = !hidden;
    notifyListeners();
  }

  void _fail(String m) {
    message = m;
    errors++;
    HapticFeedback.mediumImpact();
  }

  Future<void> signIn() async {
    if (email.text.trim().isEmpty || password.text.isEmpty) {
      _fail('Enter your email and password.');
      return notifyListeners();
    }
    message = null;
    await runBusyFuture(
      _session.signIn(email.text, password.text).catchError((Object e) {
        _fail(errorText(e));
      }),
    );
  }

  Future<String> reset() async {
    if (email.text.trim().isEmpty) return 'Enter your email first.';
    try {
      await _session.resetPassword(email.text);
      return 'Password reset link sent to ${email.text.trim()}.';
    } catch (e) {
      return errorText(e);
    }
  }

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }
}

/// Web panel sarkha login — Core User email + password.
class LoginView extends StatelessWidget {
  const LoginView({super.key});

  @override
  Widget build(BuildContext context) {
    return ViewModelBuilder<LoginViewModel>.reactive(
      viewModelBuilder: LoginViewModel.new,
      builder: (context, vm, _) {
        final err = vm.message ?? vm.blocked;
        final muted = Wa.muted(context);
        return Scaffold(
          body: SafeArea(
            child: Stack(
              children: [
                Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(Sp.side, 56, Sp.side, Sp.xl),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 420),
                      child: AutofillGroup(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const Center(child: Logo(size: 64)),
                            const SizedBox(height: Sp.xl),
                            Rise(
                              index: 1,
                              child: Text('Welcome back', textAlign: TextAlign.center, style: Ty.screenTitle.copyWith(fontSize: 26, color: Wa.text(context))),
                            ),
                            const SizedBox(height: 6),
                            Rise(
                              index: 2,
                              child: Text('Sign in to MultiSarv Core with your Core account', textAlign: TextAlign.center, style: Ty.body.copyWith(color: muted)),
                            ),
                            const SizedBox(height: Sp.xl),
                            Rise(
                              index: 3,
                              child: Shake(
                                trigger: vm.errors,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    const _Label('Email'),
                                    TextField(
                                      controller: vm.email,
                                      keyboardType: TextInputType.emailAddress,
                                      autofillHints: const [AutofillHints.email],
                                      textInputAction: TextInputAction.next,
                                      decoration: const InputDecoration(hintText: 'you@company.com', prefixIcon: Icon(Icons.alternate_email_rounded, size: 20)),
                                    ),
                                    const SizedBox(height: Sp.lg),
                                    const _Label('Password'),
                                    TextField(
                                      controller: vm.password,
                                      obscureText: vm.hidden,
                                      autofillHints: const [AutofillHints.password],
                                      textInputAction: TextInputAction.done,
                                      onSubmitted: (_) => vm.signIn(),
                                      decoration: InputDecoration(
                                        hintText: '••••••••',
                                        prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                                        suffixIcon: IconButton(
                                          icon: AnimatedSwitcher(
                                            duration: const Duration(milliseconds: 200),
                                            transitionBuilder: (c, a) => ScaleTransition(scale: a, child: c),
                                            child: Icon(vm.hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined, key: ValueKey(vm.hidden), size: 20),
                                          ),
                                          onPressed: vm.toggleHidden,
                                        ),
                                      ),
                                    ),
                                    AnimatedSize(
                                      duration: const Duration(milliseconds: 250),
                                      curve: easeOutSoft,
                                      child: err == null ? const SizedBox(width: double.infinity) : _Error(err),
                                    ),
                                    const SizedBox(height: Sp.xl),
                                    FilledButton(
                                      onPressed: vm.isBusy ? null : vm.signIn,
                                      child: vm.isBusy
                                          ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                                          : const Text('Sign in'),
                                    ),
                                    const SizedBox(height: Sp.xs),
                                    TextButton(
                                      onPressed: () async {
                                        final msg = await vm.reset();
                                        if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
                                      },
                                      child: const Text('Forgot password?'),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: Sp.xl),
                            Rise(
                              index: 4,
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.verified_user_outlined, size: 14, color: muted),
                                  const SizedBox(width: 6),
                                  Text('Secured by MultiSarv Core', style: Ty.small.copyWith(color: muted)),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                // Scroll area chya var — nahi tar tap pochat nahi.
                const Positioned(top: 4, right: 4, child: ThemeToggle()),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(left: 2, bottom: 6),
    child: Text(text, style: Ty.caption.copyWith(fontWeight: FontWeight.w600, color: Wa.text(context))),
  );
}

class _Error extends StatelessWidget {
  const _Error(this.text);
  final String text;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme.error;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: Sp.md),
      padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: 10),
      decoration: BoxDecoration(color: c.withValues(alpha: .1), borderRadius: BorderRadius.circular(Rad.md)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.error_outline_rounded, size: 18, color: c),
          const SizedBox(width: Sp.sm),
          Expanded(child: Text(text, style: Ty.caption.copyWith(color: c))),
        ],
      ),
    );
  }
}
