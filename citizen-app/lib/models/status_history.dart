/// Timeline entry tracking a report's status transition.
class StatusHistory {
  final int id;
  final int reportId;
  final String status;
  final String? remarks;
  final DateTime? createdAt;
  final int? changedBy;
  final String? adminName;

  const StatusHistory({
    required this.id,
    required this.reportId,
    required this.status,
    this.remarks,
    this.createdAt,
    this.changedBy,
    this.adminName,
  });

  factory StatusHistory.fromJson(Map<String, dynamic> json) {
    return StatusHistory(
      id: json['id'] is int
          ? json['id'] as int
          : int.parse(json['id'].toString()),
      reportId: json['report_id'] is int
          ? json['report_id'] as int
          : (json['report_id'] != null
                ? int.parse(json['report_id'].toString())
                : 0),
      status: json['status'] as String? ?? 'pending',
      remarks: json['remarks'] as String?,
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'].toString())
          : (json['changed_at'] != null
                ? DateTime.tryParse(json['changed_at'].toString())
                : null),
      changedBy: json['changed_by'] is int
          ? json['changed_by'] as int
          : (json['admin_id'] is int ? json['admin_id'] as int : null),
      adminName: json['admin_name'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'report_id': reportId,
      'status': status,
      'remarks': remarks,
      'created_at': createdAt?.toIso8601String(),
      if (changedBy != null) 'changed_by': changedBy,
      if (adminName != null) 'admin_name': adminName,
    };
  }

  @override
  String toString() =>
      'StatusHistory(id: $id, reportId: $reportId, status: $status)';
}
