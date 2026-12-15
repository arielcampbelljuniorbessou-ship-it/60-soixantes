from decimal import Decimal

from .models import AverageSnapshot, Note


def normalize_cc(value, scale):
    raw = Decimal(str(value))
    scale_decimal = Decimal(str(scale))
    return raw * Decimal('20') / scale_decimal


def average_message(average):
    if average < Decimal('10'):
        return 'Continue tes efforts, tu peux progresser.'
    if average < Decimal('13'):
        return 'Acceptable — continue comme ça.'
    if average < Decimal('15'):
        return 'Bonne moyenne — félicitations.'
    return 'Très bonne moyenne — félicitations.'


def build_dashboard(student):
    subjects = []
    total_weighted = Decimal('0')
    total_coefficients = Decimal('0')
    matieres = list(
        student.filiere.matieres.filter(promo=student.promo).select_related('filiere', 'promo')
    )
    notes_by_subject = {}
    for note in Note.objects.filter(student=student, matiere__in=matieres):
        notes_by_subject.setdefault(note.matiere_id, []).append(note)

    for matiere in matieres:
        subject_notes = notes_by_subject.get(matiere.id, [])
        cc_notes = [note for note in subject_notes if note.type == Note.Type.CC]

        normalized_cc = [
            normalize_cc(note.value, note.scale)
            for note in cc_notes
        ]
        cc_average = (
            sum(normalized_cc, Decimal('0')) / Decimal(len(normalized_cc))
            if normalized_cc
            else None
        )

        exam_note = next(
            (note for note in subject_notes if note.type == Note.Type.EXAMEN),
            None,
        )
        exam_value = (
            Decimal(str(exam_note.value))
            if exam_note is not None
            else None
        )

        subject_average = None
        if cc_average is not None and exam_value is not None:
            subject_average = cc_average * Decimal('0.40') + exam_value * Decimal('0.60')
        elif cc_average is not None:
            subject_average = cc_average
        elif exam_value is not None:
            subject_average = exam_value

        if subject_average is not None:
            coefficient = Decimal(str(matiere.coefficient))
            total_weighted += subject_average * coefficient
            total_coefficients += coefficient

        subjects.append({
            'id': str(matiere.id),
            'name': matiere.name,
            'coefficient': matiere.coefficient,
            'cc_average': cc_average,
            'exam': exam_value,
            'average': subject_average,
        })

    general_average = (
        total_weighted / total_coefficients
        if total_coefficients
        else None
    )

    return {
        'subjects': subjects,
        'general_average': general_average,
        'message': average_message(general_average) if general_average is not None else '',
    }


def record_average_snapshot(student):
    general_average = build_dashboard(student)['general_average']
    if general_average is not None:
        general_average = general_average.quantize(Decimal('0.01'))
    return AverageSnapshot.objects.create(
        student=student,
        average=general_average,
    )
